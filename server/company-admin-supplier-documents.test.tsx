// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompanyAdminSupplierOperationalDetail from "@/components/CompanyAdminSupplierOperationalDetail";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({
    rpc: mocks.rpc,
    storage: {
      from: () => ({
        upload: mocks.upload,
        createSignedUrl: mocks.createSignedUrl,
      }),
    },
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-user" } }, error: null }) },
    from: () => ({ upsert: vi.fn().mockResolvedValue({ error: null }) }),
  }),
}));

const documentRow = {
  id: "document-1",
  document_type: "gst_certificate",
  file_name: "supplier-gst.pdf",
  storage_path: "supplier-1/document-1.pdf",
  mime_type: "application/pdf",
  review_status: "pending",
  review_note: null,
  created_at: "2026-12-20T00:00:00.000Z",
};
const detail = {
  purchase_orders: [], dispatches: [], grns: [], invoices: [], credit_exposure: [],
  documents: [documentRow], onboarding: {}, performance: {},
  alerts: { delayed_dispatches: 0, credit_limit_risks: 0 },
};

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.upload.mockReset();
  mocks.createSignedUrl.mockReset();
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "get_lokli_company_admin_supplier_operational_detail") return { data: detail, error: null };
    if (name === "get_lokli_company_admin_supplier_audit_history") return { data: [], error: null };
    if (name === "get_lokli_company_admin_supplier_relationships") return { data: [], error: null };
    if (name === "admin_review_lokli_supplier_document") return { data: { id: documentRow.id, review_status: "verified" }, error: null };
    return { data: [], error: null };
  });
});

afterEach(() => cleanup());

describe("Company Admin supplier document review", () => {
  it("saves an individual review status and note through the guarded RPC", async () => {
    render(<CompanyAdminSupplierOperationalDetail organizationId="supplier-1" />);
    await screen.findByText("supplier-gst.pdf");
    fireEvent.change(screen.getByLabelText("Review status supplier-gst.pdf"), { target: { value: "verified" } });
    fireEvent.change(screen.getByLabelText("Review note supplier-gst.pdf"), { target: { value: "GST certificate checked" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));

    await waitFor(() => {
      expect(mocks.rpc).toHaveBeenCalledWith("admin_review_lokli_supplier_document", {
        p_document_id: "document-1",
        p_review_status: "verified",
        p_review_note: "GST certificate checked",
      });
    });
  });

  it("rejects unsupported upload types before writing to Storage", async () => {
    render(<CompanyAdminSupplierOperationalDetail organizationId="supplier-1" />);
    const input = await screen.findByLabelText("Upload PDF / image");
    const invalidFile = new File(["not a document"], "script.exe", { type: "application/octet-stream" });
    fireEvent.change(input, { target: { files: [invalidFile] } });

    expect((await screen.findByRole("alert")).textContent).toContain("Upload a PDF, JPG, PNG or WebP file.");
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
