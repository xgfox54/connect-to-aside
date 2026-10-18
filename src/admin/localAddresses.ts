import { isLoopbackHost } from "../adapters/aside/urlPolicy.js";
import { BridgeError } from "../core/util.js";

export function localAddressPorts(value: unknown, bridgePorts: readonly number[]): number[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw new BridgeError("INVALID_LOCAL_ADDRESS", "이 PC의 접근 허용 주소는 100개 이하의 목록으로 입력하세요.");
  }
  const ports = new Set<number>();
  for (const entry of value) {
    if (typeof entry !== "string" || !entry.trim()) {
      throw new BridgeError("INVALID_LOCAL_ADDRESS", "빈 주소를 제외하고 한 줄에 주소 하나씩 입력하세요.");
    }
    let url: URL;
    try {
      const address = entry.trim();
      url = new URL(/^\d+$/.test(address) ? `http://127.0.0.1:${address}` : address);
    } catch {
      throw new BridgeError("INVALID_LOCAL_ADDRESS", "주소를 확인하세요. 예: http://127.0.0.1:10100");
    }
    if (!["http:", "https:"].includes(url.protocol) || !isLoopbackHost(url.hostname)) {
      throw new BridgeError("INVALID_LOCAL_ADDRESS", "이 목록에는 localhost 또는 127.0.0.1 같은 이 PC의 웹페이지 주소만 입력하세요.");
    }
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new BridgeError("INVALID_LOCAL_ADDRESS", "주소에는 로그인 정보, 경로, 검색 조건을 넣지 마세요. 예: http://127.0.0.1:10100");
    }
    const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
    if (port < 1 || bridgePorts.includes(port)) {
      throw new BridgeError("LOCAL_ADDRESS_BLOCKED", "Connect to Aside 자체의 관리·연결 주소와 0번 포트는 허용할 수 없습니다.");
    }
    ports.add(port);
  }
  return Array.from(ports);
}
