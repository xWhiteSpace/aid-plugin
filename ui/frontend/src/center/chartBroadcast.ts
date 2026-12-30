export type ChartPeerMessage = {
  chartId: string;
  sender: string;
  positions: Record<string, { x: number; y: number }>;
};

export function chartChannelName(chartId: string): string {
  return `aid-chart-${chartId}`;
}

export function openChartChannel(chartId: string): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  return new BroadcastChannel(chartChannelName(chartId));
}

export function peerSenderId(): string {
  return `tab-${Math.random().toString(36).slice(2)}`;
}
