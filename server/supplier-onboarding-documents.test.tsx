// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SupplierOnboardingDocuments from "@/components/SupplierOnboardingDocuments";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  insert: vi.fn(),
  select: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => table === "supplier_onboarding_documents"
          ? { order: mocks.select }
          : { maybeSingle: mocks.select },
      }),
      insert: mocks.insert,
      upsert: mocks.upsert,
    }),
  }),
}));

beforeEach(() => {
  mocks.upload.mockReset().mockResolvedValue({ error: null });
  mocks.remove.mockReset().mockResolvedValue({ error: null });
  mocks.insert.mockReset().mockResolvedValue({ error: { message: "metadata insert failed" } });
  mocks.select.mockReset().mockResolvedValue({ data: [], error: null });
  mocks.upsert.mockReset().mockResolvedValue({ error: null });
});

afterEach(() => cleanup());

describe("Supplier onboarding document upload", () => {
  it("removes the uploaded object when document metadata cannot be saved", async () => {
    const { container } = render(
      <SupplierOnboardingDocuments organizationId="supplier-org" userId="supplier-user" />,
    );
    await screen.findByText("No documents uploaded.");
    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    const file = new File(["supplier document"], "gst-certificate.pdf", { type: "application/pdf" });

    fireEvent.change(input!, { target: { files: [file] } });

    await screen.findByText("metadata insert failed");
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    const uploadedPath = mocks.remove.mock.calls[0][0][0] as string;
    expect(uploadedPath).toMatch(/^supplier-org\/[0-9a-f-]+\.pdf$/i);
  });
});
