import { GAME_CONFIG } from '@taverna/config';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function stripControlChars(input: string): string {
  // Remove caracteres de controle ASCII exceto espaços comuns
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u001F\u007F]/g, '');
}

/**
 * Sanitiza texto de chat contra XSS e aplica limite máximo de caracteres.
 */
export function sanitizeChatText(raw: string): string {
  const cleaned = stripControlChars(raw).trim();
  const escaped = cleaned.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
  return escaped.slice(0, GAME_CONFIG.chat.maxLength);
}

/**
 * Sanitiza apelido de jogador removendo tags/controle e limitando tamanho.
 */
export function sanitizeNickname(raw: string): string {
  const cleaned = stripControlChars(raw)
    .replace(/[<>]/g, '')
    .trim();
  return cleaned.slice(0, GAME_CONFIG.room.nicknameMax);
}

/**
 * Sanitiza identificador de avatar.
 */
export function sanitizeAvatar(raw: string): string {
  const cleaned = stripControlChars(raw).trim();
  return cleaned.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'aventureiro';
}
