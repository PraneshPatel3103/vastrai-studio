// Workers AI binding ([ai] in wrangler.toml), used for the FLUX.2 klein try-on.
export {};

declare global {
  interface CloudflareEnv {
    AI?: {
      run(
        model: string,
        inputs: Record<string, unknown>,
        options?: Record<string, unknown>
      ): Promise<unknown>;
    };
  }
}
