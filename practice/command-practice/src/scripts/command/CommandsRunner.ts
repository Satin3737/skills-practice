import type Command from './Command';

class CommandsRunner {
    private readonly onChange?: () => void;
    private undoList: Command[] = [];
    private redoList: Command[] = [];

    public constructor(onChange?: () => void) {
        this.onChange = onChange;
    }

    public get canUndo(): boolean {
        return !!this.undoList.length;
    }

    public get canRedo(): boolean {
        return !!this.redoList.length;
    }

    public runCommand(command: Command): void {
        command.exec();
        this.undoList.push(command);
        this.redoList = [];
        this.onChange?.();
    }

    public undo(): void {
        const command = this.undoList.pop();
        if (!command) return;
        command.undo();
        this.redoList.push(command);
        this.onChange?.();
    }

    public redo(): void {
        const command = this.redoList.pop();
        if (!command) return;
        command.exec();
        this.undoList.push(command);
        this.onChange?.();
    }
}

export default CommandsRunner;
