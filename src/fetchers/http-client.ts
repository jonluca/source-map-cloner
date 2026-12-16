import type { AgentOptions } from "http";
import * as http from "node:http";
import type { Got } from "got";
import got from "got";

// Use OpenSSL names for TLS 1.2. Some Node builds reject the IANA aliases.
const TLS_CIPHERS = [
  "TLS_AES_128_GCM_SHA256",
  "TLS_AES_256_GCM_SHA384",
  "TLS_CHACHA20_POLY1305_SHA256",
  "ECDHE-ECDSA-AES128-GCM-SHA256",
  "ECDHE-RSA-AES128-GCM-SHA256",
  "ECDHE-RSA-AES256-GCM-SHA384",
  "ECDHE-ECDSA-CHACHA20-POLY1305",
  "ECDHE-ECDSA-AES256-GCM-SHA384",
  "ECDHE-RSA-AES128-SHA",
  "ECDHE-RSA-CHACHA20-POLY1305",
  "ECDHE-RSA-AES256-SHA",
  "AES128-GCM-SHA256",
  "AES256-GCM-SHA384",
  "AES128-SHA",
  "AES256-SHA",
].join(":");

// HTTP client configuration
const HTTP_TIMEOUT = 30000; // 30 seconds

const agentOptions: AgentOptions = {
  keepAlive: true,
  family: 4, // default to ipv4
  timeout: HTTP_TIMEOUT,
} as const;

const httpAgent = new http.Agent(agentOptions);

export const agent = {
  http: httpAgent,
};

// Create a configured Got instance
export const gotClient: Got = got.extend({
  agent,
  http2: true,
  // Got 16 skips HTTP/2 when a custom HTTPS agent is supplied.
  dnsLookupIpVersion: 4,
  https: {
    rejectUnauthorized: false,
    ciphers: TLS_CIPHERS,
  },
  timeout: {
    request: HTTP_TIMEOUT,
  },
  hooks: {
    beforeError: [
      (error) => {
        const { response } = error;
        if (response) {
          error.message = `${error.message} (status: ${response.statusCode})`;
        }
        return error;
      },
    ],
  },
});
