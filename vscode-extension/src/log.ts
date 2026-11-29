import * as vscode from "vscode";

export class Logger {
  constructor(
    private readonly channel: vscode.OutputChannel,
    private readonly isDebug: () => boolean
  ) {}

  info(msg: string): void {
    this.channel.appendLine(`[${new Date().toISOString()}] ${msg}`);
  }

  debug(msg: string): void {
    if (this.isDebug()) {
      this.channel.appendLine(`[debug] ${new Date().toISOString()} ${msg}`);
    }
  }

  error(msg: string): void {
    this.channel.appendLine(`[error] ${new Date().toISOString()} ${msg}`);
  }

  dispose(): void {
    this.channel.dispose();
  }
}
