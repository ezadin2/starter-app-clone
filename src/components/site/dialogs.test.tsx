import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmDialog, DialogHost, promptDialog } from "./dialogs";

afterEach(cleanup);

describe("In-app decisions and draft editing", () => {
  it("does not perform cancellation when the renter keeps the request", async () => {
    render(<DialogHost />);
    const cancelRequest = vi.fn();
    let result: Promise<boolean> = Promise.resolve(true);
    act(() => {
      result = confirmDialog("Cancel this rental request?", { title: "Cancel rental request?", confirmLabel: "Cancel request", cancelLabel: "Keep request", destructive: true });
      void result.then((confirmed) => { if (confirmed) cancelRequest(); });
    });
    fireEvent.click(screen.getByRole("button", { name: "Keep request" }));
    await expect(result).resolves.toBe(false);
    expect(cancelRequest).not.toHaveBeenCalled();
  });

  it("performs an explicitly confirmed cancellation once", async () => {
    render(<DialogHost />);
    const cancelRequest = vi.fn();
    let result: Promise<boolean> = Promise.resolve(false);
    act(() => {
      result = confirmDialog("Cancel this request?", { confirmLabel: "Cancel request" });
      void result.then((confirmed) => { if (confirmed) cancelRequest(); });
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    await expect(result).resolves.toBe(true);
    expect(cancelRequest).toHaveBeenCalledTimes(1);
  });

  it("does not decline when the reason dialog is dismissed", async () => {
    render(<DialogHost />);
    const declineRequest = vi.fn();
    let result: Promise<string | null> = Promise.resolve("");
    act(() => {
      result = promptDialog("Reason for declining", "", { title: "Decline request?", confirmLabel: "Decline request" });
      void result.then((reason) => { if (reason !== null) declineRequest(reason); });
    });
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/ }));
    await expect(result).resolves.toBeNull();
    expect(declineRequest).not.toHaveBeenCalled();
  });

  it("returns the full edited agreement including paragraphs without truncation", async () => {
    render(<DialogHost />);
    const initial = "RENTAL AGREEMENT\n\nOriginal terms";
    const edited = "RENTAL AGREEMENT\n\nReturn at 17:00.\n\nDeposit: 2,000 ETB.";
    let result: Promise<string | null> = Promise.resolve(null);
    act(() => { result = promptDialog("Update the draft", initial, { title: "Edit agreement terms", confirmLabel: "Save terms", multiline: true, maxLength: 8000 }); });
    const editor = screen.getByRole("textbox", { name: "Edit agreement terms" });
    expect(editor).toHaveValue(initial);
    fireEvent.change(editor, { target: { value: edited } });
    fireEvent.click(screen.getByRole("button", { name: "Save terms" }));
    await expect(result).resolves.toBe(edited);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("discards edited terms when the editor is closed", async () => {
    render(<DialogHost />);
    let result: Promise<string | null> = Promise.resolve("");
    act(() => { result = promptDialog("Update the draft", "Original terms", { title: "Edit agreement terms", multiline: true }); });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Unsaved terms" } });
    fireEvent.click(screen.getByRole("button", { name: /^Close$/ }));
    await expect(result).resolves.toBeNull();
  });

  it("allows 8000 agreement characters and prevents silent truncation above the existing limit", async () => {
    render(<DialogHost />);
    act(() => { void promptDialog("Update the draft", "Terms", { title: "Edit agreement terms", confirmLabel: "Save terms", multiline: true, maxLength: 8000 }); });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "x".repeat(8000) } });
    expect(screen.getByRole("button", { name: "Save terms" })).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "x".repeat(8001) } });
    expect(screen.getByRole("button", { name: "Save terms" })).toBeDisabled();
    expect(screen.getByRole("textbox")).toHaveValue("x".repeat(8001));
  });
});