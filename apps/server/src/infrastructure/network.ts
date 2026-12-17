import os from 'node:os';

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  family: 'IPv4';
  url: string;
}

export interface NetworkSummary {
  port: number;
  selectedHostIp: string | null;
  localUrl: string;
  primaryLanUrl: string | null;
  lanUrls: string[];
  interfaces: NetworkInterfaceInfo[];
}

export function detectLanInterfaces(port: number, hostIp?: string): NetworkInterfaceInfo[] {
  const raw = os.networkInterfaces();
  const list: NetworkInterfaceInfo[] = [];
  const seen = new Set<string>();

  for (const [name, entries] of Object.entries(raw)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && !seen.has(info.address)) {
        seen.add(info.address);
        list.push({
          name,
          address: info.address,
          family: 'IPv4',
          url: `http://${info.address}:${port}`,
        });
      }
    }
  }

  const trimmedHostIp = hostIp?.trim();
  if (trimmedHostIp) {
    const existingIdx = list.findIndex((i) => i.address === trimmedHostIp);
    if (existingIdx > 0) {
      const [picked] = list.splice(existingIdx, 1);
      if (picked) list.unshift(picked);
    } else if (existingIdx === -1) {
      list.unshift({
        name: 'HOST_IP',
        address: trimmedHostIp,
        family: 'IPv4',
        url: `http://${trimmedHostIp}:${port}`,
      });
    }
  }

  return list;
}

export function getNetworkSummary(port: number, hostIp?: string): NetworkSummary {
  const interfaces = detectLanInterfaces(port, hostIp);
  const lanUrls = interfaces.map((i) => i.url);
  const primaryLanUrl = lanUrls[0] ?? null;

  return {
    port,
    selectedHostIp: hostIp?.trim() || interfaces[0]?.address || null,
    localUrl: `http://127.0.0.1:${port}`,
    primaryLanUrl,
    lanUrls,
    interfaces,
  };
}

export interface StartupBannerOptions {
  port: number;
  hostIp?: string;
  activeRooms: number;
  connectedPlayers: number;
  devFrontendPort?: number;
}

export function formatStartupBanner(options: StartupBannerOptions): string {
  const summary = getNetworkSummary(options.port, options.hostIp);
  const lines: string[] = [
    'A TAVERNA — SERVIDOR ONLINE',
    '',
    `Local:      http://localhost:${summary.port}`,
  ];

  if (options.devFrontendPort) {
    lines.push(`Jogo (dev): http://localhost:${options.devFrontendPort}`);
  }

  if (summary.interfaces.length === 0) {
    lines.push('Rede local: (nenhuma interface IPv4 externa detectada)');
  } else {
    summary.interfaces.forEach((iface, idx) => {
      const label = idx === 0 ? 'Rede local:' : '           ';
      lines.push(`${label} ${iface.url} (${iface.name})`);
    });
  }

  lines.push('');
  lines.push(`Salas ativas:        ${options.activeRooms}`);
  lines.push(`Jogadores conectados: ${options.connectedPlayers}`);

  const width = Math.max(44, ...lines.map((l) => l.length)) + 4;
  const top = `╔${'═'.repeat(width)}╗`;
  const bottom = `╚${'═'.repeat(width)}╝`;
  const body = lines.map((line) => `║  ${line.padEnd(width - 2, ' ')}║`).join('\n');

  return `${top}\n${body}\n${bottom}`;
}
