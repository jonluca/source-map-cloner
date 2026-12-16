import type { NextApiRequest, NextApiResponse, PageConfig } from "next";
import { cloneSourceMaps, type SourceFile } from "source-map-cloner";
import { createNodeFetch } from "source-map-cloner/fetchers";
import { z } from "zod";
import type { SourceMapResponse, TreeNode } from "~/utils/api";

export const config = {
  api: { responseLimit: false },
  maxDuration: 300,
} satisfies PageConfig;

const requestSchema = z.object({ url: z.url({ protocol: /^https?$/ }) });

export default async function handler(req: NextApiRequest, res: NextApiResponse<SourceMapResponse>) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) {
    return res.status(415).json({ error: "Expected a JSON request body" });
  }

  const input = requestSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ error: "Enter a valid HTTP or HTTPS URL" });
  }

  try {
    const { files, stats, errors, warnings } = await cloneSourceMaps({
      urls: [input.data.url],
      fetch: createNodeFetch(),
      cleanupKnownInvalidFiles: true,
    });
    const sources = Array.from(files, ([path, content]) => ({ path, content }));
    res.status(200).json({
      files: sources,
      stats,
      errors,
      warnings,
      directoryStructure: buildDirectoryStructure(sources),
    });
  } catch (error) {
    console.error("Source map extraction failed", error);
    res.status(500).json({ error: "Failed to fetch source maps" });
  }
}

function buildDirectoryStructure(files: SourceFile[]): TreeNode {
  const root: TreeNode = {
    name: "/",
    type: "directory",
    children: [],
  };

  files.forEach((file) => {
    const parts = file.path.split("/").filter(Boolean);
    let current = root;

    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;

      current.children ??= [];

      let child = current.children.find((c) => c.name === part);

      if (!child) {
        child = {
          name: part,
          type: isFile ? "file" : "directory",
          ...(isFile ? { path: file.path } : { children: [] }),
        };
        current.children.push(child);
      }

      if (!isFile) {
        current = child;
      }
    });
  });

  return root;
}
