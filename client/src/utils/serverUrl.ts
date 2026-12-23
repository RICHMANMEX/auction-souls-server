export function getServerBase(): string {
  const host = window.location.hostname;
  if (host.includes('devtunnels.ms') || host.includes('onrender.com')) {
    return `https://${host}`;
  }
  return `${window.location.protocol}//${host}:2567`;
}

export function getWebSocketUrl(): string {
  const host = window.location.hostname;
  if (host.includes('devtunnels.ms') || host.includes('onrender.com')) {
    return `wss://${host}`; // без порта — туннель сам проксирует
  }
  const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
  return `${protocol}${host}:2567`;
}