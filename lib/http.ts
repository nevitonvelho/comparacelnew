/** Web-standard HTTP helpers shared by Astro APIs and the admin worker. */
type CookieOptions = {
  name?: string; value?: string; path?: string; domain?: string;
  httpOnly?: boolean; secure?: boolean; sameSite?: 'lax' | 'strict' | 'none';
  maxAge?: number; expires?: Date;
};

export class ServerRequest extends Request {
  get urlInfo() { return new URL(this.url); }
  get cookies() {
    return { get: (name: string) => {
      const pair = (this.headers.get('cookie') || '').split(';').map(value => value.trim()).find(value => value.startsWith(name + '='));
      if (!pair) return undefined;
      const raw = pair.slice(name.length + 1);
      try { return { name, value: decodeURIComponent(raw) }; }
      catch { return { name, value: raw }; }
    } };
  }
}

export class ServerResponse extends Response {
  static json(value: unknown, init: ResponseInit = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return new ServerResponse(JSON.stringify(value), { ...init, headers });
  }
  static redirect(url: string | URL, status = 307) {
    return new ServerResponse(null, { status, headers: { Location: String(url) } });
  }
  get cookies() {
    return { set: (name: string | CookieOptions, value?: string, options: CookieOptions = {}) => {
      if (typeof name === 'object') { options = name; value = name.value; name = name.name || ''; }
      if (!/^[!#$%&'*+\-.^_`|~\w]+$/.test(name)) throw new TypeError('Invalid cookie name');
      let cookie = `${name}=${encodeURIComponent(value ?? '')}; Path=${options.path || '/'}`;
      if (options.domain) cookie += `; Domain=${options.domain}`;
      if (options.maxAge !== undefined) cookie += `; Max-Age=${Math.floor(options.maxAge)}`;
      if (options.expires) cookie += `; Expires=${options.expires.toUTCString()}`;
      if (options.httpOnly) cookie += '; HttpOnly';
      if (options.secure) cookie += '; Secure';
      if (options.sameSite) cookie += `; SameSite=${options.sameSite[0].toUpperCase()}${options.sameSite.slice(1)}`;
      if (/[\r\n]/.test(cookie)) throw new TypeError('Invalid cookie attributes');
      this.headers.append('Set-Cookie', cookie);
    } };
  }
}
