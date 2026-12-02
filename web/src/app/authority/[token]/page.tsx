import { Suspense } from "react";
import { AuthorityConfirm } from "./AuthorityConfirm";

export default function AuthorityConfirmPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p style={{ margin: 40 }}>Loading...</p>}>
      <AuthorityConfirm params={params} />
    </Suspense>
  );
}