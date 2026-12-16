import enMessages from "../../messages/en.json";

export type ShellMessages = typeof enMessages;

export function getShellMessages(): ShellMessages {
  return enMessages;
}
