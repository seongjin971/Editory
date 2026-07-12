import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getSafeNextPath } from "@/lib/navigation";
import { SignupForm } from "./signup-form";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await getCurrentSession()) {
    redirect("/");
  }

  const { next } = await searchParams;
  const nextPath = getSafeNextPath(next);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--background)] px-5 py-10">
      <section className="w-full max-w-md rounded-lg border border-[var(--line)] bg-white p-7 shadow-sm">
        <p className="text-sm font-semibold text-[var(--accent)]">Editory</p>
        <h1 className="mt-2 text-2xl font-bold">테스터 회원가입</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
          관리자에게 받은 초대 코드로 계정을 만드세요. 프로젝트와 원고는
          계정별로 분리됩니다.
        </p>
        <SignupForm nextPath={nextPath} />
        <p className="mt-5 text-center text-sm text-[var(--muted)]">
          이미 계정이 있나요?{" "}
          <Link
            className="font-semibold text-[var(--accent)] hover:underline"
            href={`/login?next=${encodeURIComponent(nextPath)}`}
          >
            로그인
          </Link>
        </p>
      </section>
    </main>
  );
}
