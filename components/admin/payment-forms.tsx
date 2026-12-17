import { useId } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { Label, adminInput } from "@/components/admin/ui";
import { naira } from "@/lib/format";
import { approvePayment, rejectPayment } from "@/app/admin/(app)/bookings/actions";

export type PaymentCheck = { booking_id: string; overdue: boolean; waiting_hours: number | null; same_reference: string[]; same_receipt: string[] };

/**
 * Approve and reject, side by side. Staff must type the amount they can see
 * in the bank account; the database refuses a mismatch unless the owner
 * overrides it with a note.
 */
export function VerifyPaymentForms({ bookingId, reference, total, owner }: { bookingId: string; reference: string; total: number; owner: boolean }) {
  const id = useId();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ActionForm action={approvePayment} confirm={`Approve ${reference}? Only if you can see the money in the bank account, not just on the receipt.`}>
        <input type="hidden" name="id" value={bookingId} />
        <Label htmlFor={`${id}-amount`}>Amount you can see in the bank account (₦)</Label>
        <input
          id={`${id}-amount`}
          name="amount"
          required
          inputMode="numeric"
          autoComplete="off"
          placeholder={`Total due: ${naira(total)}`}
          className={adminInput}
        />
        <p className="mt-1 text-xs text-ink-soft">Check the bank app or statement. A receipt screenshot alone isn&apos;t proof.</p>
        <div className="mt-3">
          <Label htmlFor={`${id}-notes`}>Note {owner ? "(required if the amount differs)" : "(optional)"}</Label>
          <input id={`${id}-notes`} name="notes" className={adminInput} placeholder="e.g. Seen in GTB app 15:42" />
        </div>
        {owner && (
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" name="override" className="mt-0.5 size-4 accent-turquoise" />
            <span>Accept a different amount (owner only). Explain why in the note.</span>
          </label>
        )}
        <SubmitButton className="mt-3">Approve payment</SubmitButton>
      </ActionForm>
      <ActionForm action={rejectPayment}>
        <input type="hidden" name="id" value={bookingId} />
        <Label htmlFor={`${id}-reason`}>Reason (the customer sees this)</Label>
        <input id={`${id}-reason`} name="reason" required className={adminInput} placeholder="e.g. We can only see ₦40,000 of ₦60,000" />
        <p className="mt-1 text-xs text-ink-soft">The customer gets a fresh hold to send the right amount or receipt.</p>
        <SubmitButton variant="danger" className="mt-3">Reject and ask again</SubmitButton>
      </ActionForm>
    </div>
  );
}

export function DuplicateWarnings({ check }: { check?: Pick<PaymentCheck, "same_reference" | "same_receipt"> | null }) {
  if (!check || (!check.same_reference.length && !check.same_receipt.length)) return null;
  return (
    <div role="alert" className="mt-3 space-y-1 rounded-xl bg-red/5 p-3 text-sm ring-1 ring-red/30">
      {check.same_receipt.length > 0 && (
        <p><strong className="text-red-bright">Same receipt file</strong> was uploaded for {check.same_receipt.join(", ")}. One transfer can&apos;t pay for two bookings.</p>
      )}
      {check.same_reference.length > 0 && (
        <p><strong className="text-red-bright">Same transfer reference</strong> was used on {check.same_reference.join(", ")}. Check the bank account carefully.</p>
      )}
    </div>
  );
}
