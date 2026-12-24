export abstract class FileStorage {
    abstract putObject(input: { key: string; body: Buffer; contentType: string }): Promise<void>;
    abstract getObject(key: string): Promise<{ body: Buffer; contentType?: string }>;
    abstract deleteObject(key: string): Promise<void>;
}