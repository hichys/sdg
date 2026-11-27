import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type LocalAlert = {
  title: string;
  body: string;
};

function escapePsSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

/** Windows balloon / toast from this Node process. No browser required. */
export async function showLocalNotification(alert: LocalAlert): Promise<void> {
  if (process.platform !== "win32") {
    console.info(`[alert] ${alert.title}: ${alert.body}`);
    return;
  }

  const title = escapePsSingleQuoted(alert.title);
  const body = escapePsSingleQuoted(alert.body);
  const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = [System.Drawing.SystemIcons]::Information
$notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
$notify.BalloonTipTitle = '${title}'
$notify.BalloonTipText = '${body}'
$notify.Text = 'LYD SDG Rates'
$notify.Visible = $true
$notify.ShowBalloonTip(10000)
Start-Sleep -Seconds 11
$notify.Visible = $false
$notify.Dispose()
`;

  await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    { windowsHide: true, timeout: 20_000 },
  );
}
