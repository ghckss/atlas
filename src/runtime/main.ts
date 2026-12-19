import {
  createLocalRuntime,
  loadRuntimeConfig,
  startDiscordGateway,
  startHttpServer
} from ".";

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

async function main(): Promise<void> {
  const config = loadRuntimeConfig(process.env);
  const runtime = createLocalRuntime(config);
  const server = startHttpServer(runtime, config);

  server.on("listening", () => {
    console.log(
      `Atlas runtime listening on http://${config.http.host}:${config.port}`
    );
  });
  const discordClient = await startDiscordGateway(runtime, config, {
    info(message) {
      console.log(`${new Date().toISOString()} ${message}`);
    },
    error(message, error) {
      console.error(
        `${new Date().toISOString()} ${message}`,
        error instanceof Error ? error.stack ?? error.message : String(error ?? "")
      );
    }
  });

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      discordClient?.destroy();
      server.close(() => {
        process.exit(0);
      });
    });
  }
}
