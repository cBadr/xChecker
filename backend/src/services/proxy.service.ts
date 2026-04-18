import { storage } from './storage.service';
import type { ProxyConfig, ProxyMode } from '../types';

let rotationIndex = 0;

export const proxyService = {
  getActiveProxy(mode: ProxyMode, fixedProxyId?: string): ProxyConfig | undefined {
    if (mode === 'none') return undefined;

    const proxies = storage.getProxies().filter(p => p.status === 'active');
    if (proxies.length === 0) return undefined;

    if (mode === 'fixed' && fixedProxyId) {
      return proxies.find(p => p.id === fixedProxyId);
    }

    if (mode === 'random') {
      rotationIndex = (rotationIndex + 1) % proxies.length;
      const proxy = proxies[rotationIndex];
      storage.updateProxy(proxy.id, {
        usageCount: proxy.usageCount + 1,
        lastUsed: new Date().toISOString(),
      });
      return proxy;
    }

    return undefined;
  },
};
