import { createInterface } from 'node:readline';

// Asks for a secret in the terminal without showing what is typed.
export function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    const output = rl as unknown as { _writeToOutput: (text: string) => void };
    let questionShown = false;
    output._writeToOutput = (text: string) => {
      // Show the question once; hide every keystroke after it.
      if (!questionShown) {
        process.stdout.write(text);
        questionShown = true;
      }
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}
