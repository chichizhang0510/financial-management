import { getApp } from "@/bootstrap";
import { handleRouteError, jsonError } from "../../_lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const uploads = form.getAll("files").filter((value): value is File => value instanceof File);
    if (uploads.length === 0) {
      return jsonError("csv_empty", "Choose at least one CSV file.", 400);
    }
    const files = await Promise.all(
      uploads.map(async (file) => ({
        filename: file.name,
        text: await file.text(),
      })),
    );
    return Response.json(await getApp().importCsv(files));
  } catch (err) {
    return handleRouteError(err);
  }
}
