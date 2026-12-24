import { analyzeUpload, type UploadedFile } from "@/lib/analyze";
import { streamCard } from "@/lib/stream";
import { UserError } from "@/lib/types";

export const maxDuration = 300;
const MAX_BYTES = 25 * 1024 * 1024;

export async function POST(request: Request) {
  // Refuse oversized bodies before reading them into memory.
  const tooLarge = Number(request.headers.get("content-length") ?? 0) > MAX_BYTES * 2 + 10_000;
  const form = tooLarge ? null : await request.formData().catch(() => null);
  return streamCard(async (progress) => {
    if (tooLarge) throw new UserError("Each file can be up to 25 MB.");
    const read = async (name: string): Promise<UploadedFile | null> => {
      const file = form?.get(name);
      if (!(file instanceof File) || file.size === 0) return null;
      if (file.size > MAX_BYTES) throw new UserError(`${file.name} is over 25 MB.`);
      return { name: file.name, data: new Uint8Array(await file.arrayBuffer()) };
    };
    const latest = await read("latest");
    if (!latest) throw new UserError("Choose a 10-K file to upload.");
    return analyzeUpload(latest, await read("prior"), progress);
  });
}
