export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  netmask: string;
  family: 'IPv4' | 'IPv6';
  mac: string;
  cidr: string | null;
  internal: boolean;
  isPrimaryCandidate: boolean;
  kind: 'wifi' | 'ethernet' | 'hotspot' | 'virtual' | 'loopback' | 'other';
}

export interface NetworkStatusResponse {
  hostname: string;
  platform: string;
  bindHost: string;
  port: number;
  protocol: 'http' | 'https';
  httpsEnabled: boolean;
  primaryLanIp: string | null;
  primaryInterfaceName: string | null;
  lanUrls: string[];
  mdns: {
    enabled: boolean;
    published: boolean;
    serviceName: string | null;
    hostHint: string | null;
    error: string | null;
  };
  staticPwaServed: boolean;
  timestamp: string;
}

export interface NetworkInterfacesResponse {
  primaryLanIp: string | null;
  interfaces: NetworkInterfaceInfo[];
  timestamp: string;
}

export interface NetworkConnectionInfoResponse {
  serverUrl: string;
  alternateUrls: string[];
  protocol: 'http' | 'https';
  port: number;
  primaryLanIp: string | null;
  pairingPin: string;
  pairingExpiresAt: string;
  qrPayloadUrl: string;
  qrDataUrl: string;
  firewallGuidance: {
    platform: string;
    summary: string;
    commands: string[];
  };
  httpsGuidance: {
    enabled: boolean;
    summary: string;
    caDownloadPath: string | null;
  };
  hotspotTips: string[];
}

export interface NetworkDiagnosticCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'info';
  detail: string;
  remediation?: string;
}

export interface NetworkDiagnosticsResponse {
  serverTime: string;
  reachableFromLan: boolean;
  primaryLanIp: string | null;
  port: number;
  protocol: 'http' | 'https';
  mdnsPublished: boolean;
  relayAvailable: boolean;
  clientObservedIp: string | null;
  checks: NetworkDiagnosticCheck[];
}

