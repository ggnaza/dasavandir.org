"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function EnrollButton({ courseId, isPaid, label }: { courseId: string; isPaid: boolean; label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleEnroll() {
    setLoading(true);
    setError("");
    try {
      // Paid course → start checkout (create an order, then go to the payment page). Free → enrol directly.
      if (isPaid) {
        const res = await fetch("/api/payments/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ courseId }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.alreadyEnrolled) {
            router.push(`/learn/courses/${courseId}`);
            return;
          }
          if (data?.checkoutUrl) {
            router.push(data.checkoutUrl);
            return;
          }
        }
        let msg = "Could not start checkout. Please try again.";
        try {
          const data = await res.json();
          if (data?.error) msg = data.error;
        } catch {
          /* ignore */
        }
        setError(msg);
        setLoading(false);
        return;
      }

      const res = await fetch("/api/enrollments/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId }),
      });
      if (res.ok) {
        router.push(`/learn/courses/${courseId}`);
        return;
      }
      // Surface server error instead of silently failing
      let msg = "Failed to enroll. Please try again.";
      try {
        const data = await res.json();
        if (data?.error) msg = data.error;
      } catch {
        const text = await res.text().catch(() => "");
        if (text) msg = text;
      }
      setError(msg);
      setLoading(false);
    } catch (e) {
      setError("Network error — please try again.");
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        onClick={handleEnroll}
        disabled={loading}
        className="inline-block w-full rounded-full px-8 py-4 text-sm font-black uppercase tracking-wider text-white transition-colors hover:bg-[#EF5F10] disabled:opacity-60"
        style={{ backgroundColor: "#7000E3" }}
      >
        {loading ? "…" : label ?? (isPaid ? "Enroll now →" : "Enroll for free →")}
      </button>
      {error && (
        <p className="mt-2 text-sm text-red-600 text-center">{error}</p>
      )}
    </div>
  );
}
