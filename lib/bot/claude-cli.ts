// Doc bill bang `claude -p` tren may nha (goi Max, khong can API key).
// Anh di thang vao tin nhan, KHONG cap cong cu nao: chu gai trong anh khong sai duoc may doc file khac.
// Chi may nha import file nay; Vercel khong dung.
import { spawn } from 'child_process';
import { tmpdir } from 'os';
import { parseAiJson, SYSTEM_PROMPT } from '../bill-lines';
import { asLines, asTotal, CHECK_PROMPT, linesText, Picture, Reader } from './external';

/** Lay cau tra loi cuoi tu dau ra stream-json. Loi/khong co ket qua thi nem loi ro. */
export function resultText(stdout: string): string {
  for (const line of stdout.split('\n').reverse()) {
    if (!line.trim().startsWith('{')) continue;
    let event: any;
    try { event = JSON.parse(line); } catch { continue; }
    if (event.type !== 'result') continue;
    if (event.is_error || event.subtype !== 'success' || !String(event.result || '').trim()) {
      throw new Error(`Claude không đọc được: ${String(event.result || event.subtype || 'không rõ').slice(0, 150)}`);
    }
    return String(event.result);
  }
  throw new Error('Claude không trả về kết quả');
}

export function claudeArgs(model: string, effort: string, system: string): string[] {
  return [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--safe-mode', '--no-session-persistence', '--tools', '', '--permission-mode', 'dontAsk',
    '--model', model, '--effort', effort, '--system-prompt', system,
  ];
}

export function askClaude(
  exe: string, model: string, effort: string, system: string, text: string, image: Picture, timeoutMs = 150_000,
): Promise<string> {
  // Khong de khoa API trong moi truong: phai tinh vao goi Max.
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.CLAUDECODE;
  const media_type = image.mime === 'image/jpg' ? 'image/jpeg' : image.mime;
  const message = { type: 'user', message: { role: 'user', content: [
    { type: 'image', source: { type: 'base64', media_type, data: image.bytes.toString('base64') } },
    { type: 'text', text },
  ] } };

  return new Promise((resolve, reject) => {
    const child = spawn(exe, claudeArgs(model, effort, system), { cwd: tmpdir(), env, windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Claude đọc quá lâu')); }, timeoutMs);
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { err += chunk; });
    child.on('error', e => { clearTimeout(timer); reject(new Error(`Không chạy được Claude: ${e.message}`)); });
    child.on('close', () => {
      clearTimeout(timer);
      try { resolve(resultText(out)); }
      catch (e: any) { reject(new Error(err.trim() ? `${e.message} (${err.trim().slice(0, 150)})` : e.message)); }
    });
    child.stdin.on('error', () => { /* loi that se bao o 'close' */ });
    child.stdin.end(JSON.stringify(message) + '\n');
  });
}

export function claudeExe(): string {
  return process.env.CLAUDE_EXE || `${process.env.APPDATA}/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe`;
}

export function claudeReader(exe = claudeExe(), model = process.env.BOT_CLAUDE_MODEL || 'claude-sonnet-5-5'): Reader {
  return {
    lines: async (image, note) =>
      asLines(parseAiJson(await askClaude(exe, model, 'high', SYSTEM_PROMPT, linesText(note), image), '')),
    total: async image =>
      asTotal(parseAiJson(await askClaude(exe, model, 'high', CHECK_PROMPT, 'Trả về object JSON.', image), '')),
  };
}
