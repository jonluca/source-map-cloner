import type { CloneResult, SourceFile } from "source-map-cloner";

export interface TreeNode {
  name: string;
  type: "file" | "directory";
  children?: TreeNode[];
  path?: string;
}

interface SourceMapResult extends Omit<CloneResult, "files"> {
  files: SourceFile[];
  directoryStructure: TreeNode;
}

export type SourceMapResponse = SourceMapResult | { error: string };

export async function fetchSourceMap(url: string): Promise<SourceMapResult> {
  const response = await fetch("/api/source-map", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  const data: SourceMapResponse | null = await response.json().catch(() => null);
  if (data && typeof data === "object" && "error" in data) {
    throw new Error(data.error);
  }
  if (!response.ok || !data || !Array.isArray(data.files)) {
    throw new Error(`Source map request failed (${response.status})`);
  }
  return data;
}
