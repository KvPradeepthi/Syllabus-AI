import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import UploadZone from "@/components/UploadZone";
import { MAX_UPLOAD_BYTES } from "@/lib/gemini-config";

describe("UploadZone", () => {
  it("validates file size (> 4 MB) client-side without calling onSubmitFile", () => {
    const onSubmitFile = vi.fn();
    const onSubmitText = vi.fn();
    const { container } = render(
      <UploadZone
        onSubmitFile={onSubmitFile}
        onSubmitText={onSubmitText}
        loading={false}
        error={null}
      />
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const hugeFile = new File([new Uint8Array(MAX_UPLOAD_BYTES + 10)], "huge.pdf", {
      type: "application/pdf",
    });

    fireEvent.change(input, { target: { files: [hugeFile] } });

    expect(onSubmitFile).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("4 MB");
  });

  it("preserves pasted text when generation fails", async () => {
    const user = userEvent.setup();
    const onSubmitFile = vi.fn();
    const onSubmitText = vi.fn();
    const onClearError = vi.fn();

    const { rerender } = render(
      <UploadZone
        onSubmitFile={onSubmitFile}
        onSubmitText={onSubmitText}
        loading={false}
        error={null}
        onClearError={onClearError}
      />
    );

    await user.click(screen.getByRole("button", { name: "Paste text" }));
    const textarea = screen.getByLabelText("Paste lecture notes or syllabus text");
    await user.type(textarea, "Chapter 1: Operating Systems");
    await user.click(screen.getByRole("button", { name: "Generate study suite" }));

    expect(onSubmitText).toHaveBeenCalledWith("Chapter 1: Operating Systems");

    rerender(
      <UploadZone
        onSubmitFile={onSubmitFile}
        onSubmitText={onSubmitText}
        loading={false}
        error="Gemini API rate limit hit."
        onClearError={onClearError}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Gemini API rate limit hit.");
    expect(screen.getByLabelText("Paste lecture notes or syllabus text")).toHaveValue(
      "Chapter 1: Operating Systems"
    );
  });
});
