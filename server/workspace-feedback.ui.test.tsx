// @vitest-environment jsdom
import React, { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceFeedbackForm from "@/components/WorkspaceFeedbackForm";

const mocks = vi.hoisted(() => ({ user: { id: "user-1", email: "customer@example.com" } as {id:string;email:string}|null, rpc: vi.fn() }));
vi.mock("@/contexts/SupabaseAuthContext", () => ({ useOptionalSupabaseAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("wouter", () => ({ Link: ({href,children}:{href:string;children:ReactNode}) => React.createElement("a",{href},children) }));

afterEach(() => { cleanup(); mocks.user={id:"user-1",email:"customer@example.com"}; mocks.rpc.mockReset(); });

describe("Workspace feedback intake", () => {
  it("submits authenticated customer feedback to the shared Admin inbox", async () => {
    mocks.rpc.mockResolvedValue({ data: "feedback-1", error: null });
    render(<WorkspaceFeedbackForm workspace="customer"/>);
    fireEvent.change(screen.getByLabelText("Category"), {target:{value:"delivery"}});
    fireEvent.change(screen.getByLabelText("Rating (optional)"), {target:{value:"4"}});
    fireEvent.change(screen.getByLabelText("Subject"), {target:{value:"Delivery experience"}});
    fireEvent.change(screen.getByLabelText("Message"), {target:{value:"The order arrived later than the expected time."}});
    fireEvent.click(screen.getByRole("button",{name:"Send feedback"}));
    await screen.findByRole("status");
    expect(mocks.rpc).toHaveBeenCalledWith("submit_lokli_platform_feedback",{
      p_source_workspace:"customer",p_category:"delivery",p_subject:"Delivery experience",
      p_message:"The order arrived later than the expected time.",p_rating:4,
    });
  });

  it("does not submit when the user is signed out", () => {
    mocks.user=null;
    render(<WorkspaceFeedbackForm workspace="supplier"/>);
    expect(screen.getByRole("link",{name:"sign in"})).toBeTruthy();
    expect(screen.queryByRole("button",{name:"Send feedback"})).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("shows backend validation errors and preserves the draft", async () => {
    mocks.rpc.mockResolvedValue({data:null,error:{message:"Feedback message must be at least 10 characters"}});
    render(<WorkspaceFeedbackForm workspace="retailer"/>);
    fireEvent.change(screen.getByLabelText("Subject"),{target:{value:"Stock issue"}});
    fireEvent.change(screen.getByLabelText("Message"),{target:{value:"Stock issue"}});
    fireEvent.click(screen.getByRole("button",{name:"Send feedback"}));
    await screen.findByRole("alert");
    expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe("Stock issue");
    expect(screen.getByRole("alert").textContent).toContain("at least 10 characters");
  });
});
