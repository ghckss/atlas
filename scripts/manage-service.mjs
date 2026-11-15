import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const label = "local.atlas.assistant";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const agentDirectory = join(homedir(), "Library", "LaunchAgents");
const plistPath = join(agentDirectory, `${label}.plist`);
const target = `gui/${process.getuid?.()}/${label}`;
const action = process.argv[2];

try {
  if (process.platform !== "darwin") {
    throw new Error("This service command requires macOS launchd.");
  }

  switch (action) {
    case "install": {
      const entrypoint = join(projectRoot, "dist", "src", "runtime", "main.js");
      if (!existsSync(entrypoint) || !existsSync(join(projectRoot, ".env"))) {
        throw new Error("Build the project and configure .env before installing.");
      }
      mkdirSync(agentDirectory, { recursive: true });
      mkdirSync(join(projectRoot, "logs"), { recursive: true });
      const path = process.env.PATH || `${dirname(process.execPath)}:/usr/bin:/bin`;
      const logPath = join(projectRoot, "logs", "runtime.log");
      const string = (value) => `<string>${escapeXml(value)}</string>`;
      const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${string(label)}
<key>ProgramArguments</key><array>${[
        process.execPath, "--env-file=.env", entrypoint
      ].map(string).join("")}</array>
<key>WorkingDirectory</key>${string(projectRoot)}
<key>EnvironmentVariables</key><dict><key>PATH</key>${string(path)}</dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>15</integer>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key>${string(logPath)}
<key>StandardErrorPath</key>${string(logPath)}
</dict></plist>
`;
      writeFileSync(plistPath, plist, { mode: 0o600 });
      if (isLoaded()) run(["bootout", target]);
      run(["bootstrap", `gui/${process.getuid()}`, plistPath]);
      console.log(`Installed ${label}. Logs: ${logPath}`);
      break;
    }
    case "status":
      run(["print", target]);
      break;
    case "restart":
      if (isLoaded()) {
        run(["kickstart", "-k", target]);
      } else {
        run(["bootstrap", `gui/${process.getuid()}`, plistPath]);
      }
      console.log(`Started ${label}.`);
      break;
    case "stop":
      if (isLoaded()) run(["bootout", target]);
      console.log(`Stopped ${label}. It will start again at the next login.`);
      break;
    default:
      throw new Error("Usage: node scripts/manage-service.mjs install|status|restart|stop");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

function isLoaded() {
  return spawnSync("launchctl", ["print", target], { stdio: "ignore" }).status === 0;
}

function run(args) {
  const result = spawnSync("launchctl", args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`launchctl ${args[0]} failed (${result.status}).`);
}

function escapeXml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[character]);
}
