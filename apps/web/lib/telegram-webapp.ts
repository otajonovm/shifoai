export interface TelegramWebAppLike {
  initData: string;
  ready: () => void;
  expand: () => void;
  BackButton: {
    show: () => void;
    hide: () => void;
    onClick: (handler: () => void) => void;
    offClick: (handler: () => void) => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppLike;
    };
  }
}

const SCRIPT_SRC = "https://telegram.org/js/telegram-web-app.js";

let loadPromise: Promise<TelegramWebAppLike | null> | null = null;

export function isTelegramWebApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.Telegram?.WebApp?.initData);
}

export function loadTelegramWebApp(): Promise<TelegramWebAppLike | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.Telegram?.WebApp) {
    window.Telegram.WebApp.ready();
    window.Telegram.WebApp.expand();
    return Promise.resolve(window.Telegram.WebApp);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve) => {
    const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    const finish = () => {
      const webApp = window.Telegram?.WebApp ?? null;
      if (webApp) {
        webApp.ready();
        webApp.expand();
      }
      resolve(webApp);
    };
    if (existing) {
      existing.addEventListener("load", finish, { once: true });
      if (window.Telegram?.WebApp) finish();
      return;
    }
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = finish;
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return loadPromise;
}
