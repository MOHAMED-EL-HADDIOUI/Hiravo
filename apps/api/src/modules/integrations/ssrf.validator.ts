import { URL } from 'node:url';

/**
 * Validates a webhook destination URL to prevent SSRF vulnerabilities.
 * Blocks loopback, link-local, RFC 1918 private IP subnets, and AWS/GCP cloud metadata services.
 */
export function validateWebhookUrl(targetUrl: string, allowLocalhost = false): boolean {
  try {
    const parsed = new URL(targetUrl);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    const hostname = parsed.hostname.toLowerCase();

    // Loopback checks
    if (!allowLocalhost && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1')) {
      return false;
    }

    // Cloud Metadata Service
    if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') {
      return false;
    }

    // Check for standard private IP ranges
    if (!allowLocalhost) {
      const parts = hostname.split('.').map(Number);
      if (parts.length === 4 && parts.every((p) => !isNaN(p) && p >= 0 && p <= 255)) {
        // 10.0.0.0/8
        if (parts[0] === 10) return false;
        // 172.16.0.0/12
        if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
        // 192.168.0.0/16
        if (parts[0] === 192 && parts[1] === 168) return false;
        // 169.254.0.0/16 (Link Local)
        if (parts[0] === 169 && parts[1] === 254) return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}
