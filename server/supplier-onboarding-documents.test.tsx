// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SupplierOnboardingDocuments from "@/components/SupplierOnboardingDocuments";

const mocks = vi.hoisted(() => {
  const state = {
    upload: vi.fn(),
    remove: vi.fn(),
    insert: vi.fn(),
    select: vi.fn(),
    upsert: vi.fn(),
  };
  const client = {
    storage: { from: () => ({ upload: state.upload, remove: state.remove }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => table === "supplier_onboarding_documents"
          ? { order: state.select }
          : { maybeSingle: state.select },
      }),
      insert: state.insert,
      upsert: state.upsert,
    }),
  };
  return { ...state, client };
});

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => mocks.client,
}));

beforeEach(() => {
  mocks.upload.mockReset().mockResolvedValue({ error: null });
  mocks.remove.mockReset().mockResolvedValue({ error: null });
  mocks.insert.mockReset().mockResolvedValue({ error: new Error("metadata insert failed") });
  mocks.select.mockReset().mockResolvedValue({ data: [], error: null });
  mocks.upsert.mockReset().mockResolvedValue({ error: null });
});

afterEach(() => cleanup());

describe("Supplier onboarding document upload", () => {
  it("removes the uploaded object when document metadata cannot be saved", async () => {
    const { container } = render(
      <SupplierOnboardingDocuments organizationId="supplier-org" userId="supplier-user" />,
    );
    await screen.findByText(/No documents uploaded/);
    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    const file = new File(["supplier document"], "gst-certificate.exe", { type: "application/pdf" });

    fireEvent.change(input!, { target: { files: [file] } });

    await screen.findByText("metadata insert failed");
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    const uploadedPath = mocks.remove.mock.calls[0][0][0] as string;
    expect(uploadedPath).toMatch(/^supplier-org\/onboarding\/[0-9a-f-]+\.pdf$/i);
  });
});
