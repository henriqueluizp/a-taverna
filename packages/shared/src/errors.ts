export type ErrorCode =
  | 'INVALID_PAYLOAD'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'WRONG_PASSWORD'
  | 'NOT_IN_ROOM'
  | 'NOT_YOUR_TURN'
  | 'INVALID_ACTION'
  | 'INVALID_TARGET'
  | 'INSUFFICIENT_COINS'
  | 'MUST_HIRE_MERCENARY'
  | 'OUT_OF_ORDER'
  | 'STALE_STATE'
  | 'DUPLICATE_ACTION'
  | 'WINDOW_CLOSED'
  | 'RATE_LIMITED'
  | 'GAME_NOT_STARTED'
  | 'GAME_ALREADY_STARTED'
  | 'INTERNAL';

export class TavernaError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TavernaError';
  }
}

export interface ErrorPayload {
  code: ErrorCode;
  message: string;
}
