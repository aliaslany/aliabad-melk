"use client";

import { useState } from "react";
import { ProfileGate } from "@/components/auth/profile-gate";

export function CustomerProfileGuard({
  initialProfileCompleted,
  initialFirstName,
  initialLastName,
  children,
}: {
  initialProfileCompleted: boolean;
  initialFirstName?: string | null;
  initialLastName?: string | null;
  children: React.ReactNode;
}) {
  const [done, setDone] = useState(initialProfileCompleted);
  if (!done) {
    return (
      <ProfileGate
        initialFirstName={initialFirstName}
        initialLastName={initialLastName}
        onCompleted={() => setDone(true)}
      />
    );
  }
  return <>{children}</>;
}
