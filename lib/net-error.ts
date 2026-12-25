/** サーバーとのやりとりの失敗を「届かなかった」「断られた」に分ける。届かなかった保存は消さずに送り直す */

/** 圏外・時間切れなど、サーバーの返事をもらえなかった */
export class OfflineError extends Error {
  constructor(message = "電波が届いていません") {
    super(message);
    this.name = "OfflineError";
  }
}

/** サーバーが返したエラー。code は tRPC のコード（NOT_FOUND など） */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const REJECTED = new Set(["NOT_FOUND", "BAD_REQUEST", "FORBIDDEN", "PAYLOAD_TOO_LARGE", "UNPROCESSABLE_CONTENT"]);

/** 送り直しても同じ結果になる、はっきりした拒否か。ログイン切れやサーバーの不調は含めない */
export function isRejected(err: unknown): boolean {
  return err instanceof ApiError && err.code !== null && REJECTED.has(err.code);
}

/** 端末が圏外だと分かっているか（分からない端末では false） */
export function knownOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** ms 以内に終わらなければ OfflineError にする */
export function withDeadline<T>(work: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      onTimeout?.();
      reject(new OfflineError());
    }, ms);
    work.then(resolve, reject).finally(() => clearTimeout(t));
  });
}
