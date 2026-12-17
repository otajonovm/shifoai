const ACCESS_KEY = "shifo_access_token";

export function readAccessToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.sessionStorage.getItem(ACCESS_KEY);
}

export function writeAccessToken(token: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  if (token) {
    window.sessionStorage.setItem(ACCESS_KEY, token);
  } else {
    window.sessionStorage.removeItem(ACCESS_KEY);
  }
}
