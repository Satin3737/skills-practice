import {httpErrors} from '@fastify/sensible';
import type {FastifyPluginAsyncZod} from 'fastify-type-provider-zod';
import {AccountProvider, UserRank} from '@/database/prisma/enums';
import {RefreshCookieName, TokenTypes, UserRankValue, refreshCookieOptions} from './const';
import {hashPassword, issueToken, startSession, verifyPassword} from './helper';
import OAuthService from './oauth/service';
import {
    changeUserPasswordSchema,
    changeUserRankSchema,
    getCurrentUserSchema,
    loginUserSchema,
    logoutUserSchema,
    oauthCallbackSchema,
    refreshTokenSchema,
    registerUserSchema
} from './schemas';
import {registerAuthJobs} from './sessions/jobs';
import SessionsService from './sessions/service';

const auth: FastifyPluginAsyncZod = async (fastify): Promise<void> => {
    const prisma = fastify.prisma;
    const sessionsService = new SessionsService(prisma);
    const usersService = fastify.usersService;
    const oAuthService = new OAuthService(prisma);

    registerAuthJobs(fastify, sessionsService);

    fastify.post(
        '/register',
        {schema: registerUserSchema, config: {rateLimit: {max: 5}}},
        async (req, res): Promise<void> => {
            void res.code(201).send({user: await usersService.createUser(req.body)});
        }
    );

    fastify.post(
        '/login',
        {schema: loginUserSchema, config: {rateLimit: {max: 5}}},
        async (req, res): Promise<void> => {
            const user = await usersService.verifyUser(req.body);
            void res.send({token: await startSession(res, sessionsService, user)});
        }
    );

    fastify.get('/github/callback', {schema: oauthCallbackSchema}, async (req, res): Promise<void> => {
        const {token} = await fastify.githubOAuth2.getAccessTokenFromAuthorizationCodeFlow(req);
        const user = await oAuthService.login(AccountProvider.github, token);
        void res.send({token: await startSession(res, sessionsService, user)});
    });

    fastify.get('/google/callback', {schema: oauthCallbackSchema}, async (req, res): Promise<void> => {
        const {token} = await fastify.googleOAuth2.getAccessTokenFromAuthorizationCodeFlow(req);
        const user = await oAuthService.login(AccountProvider.google, token);
        void res.send({token: await startSession(res, sessionsService, user)});
    });

    fastify.post(
        '/refresh',
        {schema: refreshTokenSchema, config: {rateLimit: {max: 5}}},
        async (req, res): Promise<void> => {
            await req.jwtVerify({onlyCookie: true});
            const {id, tokenType, tokenId, sessionId} = req.user;

            if (tokenType !== TokenTypes.refresh || !sessionId || !tokenId) throw httpErrors.unauthorized();

            const session = await sessionsService.rotateToken(sessionId, tokenId);

            if (!session || session.userId !== id) {
                void res.clearCookie(RefreshCookieName, {path: refreshCookieOptions.path});
                throw httpErrors.unauthorized();
            }

            const user = await usersService.getUserById(id);
            const accessToken = await issueToken(res, session, user);

            void res.send({token: accessToken});
        }
    );

    fastify.post('/logout', {schema: logoutUserSchema}, async (req, res): Promise<void> => {
        let sessionId: string | undefined;

        try {
            await req.jwtVerify({onlyCookie: true});
            sessionId = req.user.sessionId;
        } catch {
            fastify.log.info('Force logout');
        }

        void res.clearCookie(RefreshCookieName, {path: refreshCookieOptions.path});
        !!sessionId && (await sessionsService.deleteSession(sessionId));
        void res.send({message: 'Logout successfully'});
    });

    fastify.post('/logout-all', {schema: logoutUserSchema}, async (req, res): Promise<void> => {
        let userId: number | undefined;

        try {
            await req.jwtVerify({onlyCookie: true});
            userId = req.user.id;
        } catch {
            fastify.log.info('Force logout');
        }

        void res.clearCookie(RefreshCookieName, {path: refreshCookieOptions.path});
        !!userId && (await sessionsService.deleteAllSessions(userId));
        void res.send({message: 'Logout successfully'});
    });

    fastify.get(
        '/me',
        {schema: getCurrentUserSchema, onRequest: fastify.authGuard(UserRank.trooper)},
        async (req, res): Promise<void> => {
            void res.send({user: await usersService.getCurrentUser(req.user.id)});
        }
    );

    fastify.patch(
        '/:id/rank',
        {schema: changeUserRankSchema, onRequest: fastify.authGuard(UserRank.captain)},
        async (req, res): Promise<void> => {
            const targetId = req.params.id;
            const targetUser = await usersService.getUserById(targetId);

            const targetRank = UserRankValue[targetUser.rank];
            const newRank = UserRankValue[req.body.rank];
            const callerRank = UserRankValue[req.user.rank];

            if (targetRank >= callerRank || callerRank < newRank) throw httpErrors.forbidden();

            void res.send({user: await usersService.updateUser(targetId, req.body)});
        }
    );

    fastify.patch(
        '/change-password',
        {
            schema: changeUserPasswordSchema,
            config: {rateLimit: {max: 5}},
            onRequest: fastify.authGuard(UserRank.trooper)
        },
        async (req, res): Promise<void> => {
            const id = req.user.id;
            const user = await usersService.getUserById(id);
            const {password, newPassword} = req.body;

            if (!user.password) {
                await usersService.updateUser(id, {password: await hashPassword(newPassword)});
            } else {
                if (!password) throw httpErrors.badRequest('Current password is required');
                if (password === newPassword) throw httpErrors.badRequest('New password must be different');

                if (!(await verifyPassword(password, user.password))) throw httpErrors.badRequest('Wrong password');

                await usersService.updateUser(id, {password: await hashPassword(newPassword)});
                await sessionsService.deleteAllSessions(id);

                void res.clearCookie(RefreshCookieName, {path: refreshCookieOptions.path});
            }

            void res.send({message: 'Password updated successfully'});
        }
    );
};

export default auth;
