class Counter {
    private readonly onChange?: () => void;
    private _count: number = 0;

    public constructor(onChange?: () => void) {
        this.onChange = onChange;
    }

    public get count(): number {
        return this._count;
    }

    public set count(value: number) {
        this._count = value;
        this.onChange?.();
    }

    public increment(): void {
        this.count++;
    }

    public decrement(): void {
        this.count--;
    }

    public reset(): void {
        this.count = 0;
    }
}

export default Counter;
