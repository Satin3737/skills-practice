import type Counter from '@/scripts/Counter';
import Command from '../Command';

abstract class BaseCounterCommand extends Command {
    protected readonly counter: Counter;

    private backup: number | null = null;

    public constructor(counter: Counter) {
        super();
        this.counter = counter;
    }

    public exec(): void {
        if (this.backup !== null) throw new Error('Command is already executed');
        this.backup = this.counter.count;
        this.do();
    }

    public undo(): void {
        if (this.backup === null) throw new Error('Command is not executed');
        this.counter.count = this.backup;
        this.backup = null;
    }

    protected abstract do(): void;
}

export default BaseCounterCommand;
