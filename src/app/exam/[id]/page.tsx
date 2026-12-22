import { notFound, redirect } from "next/navigation";
import { ExamClient } from "@/components/exam/exam-client";
import { AppError } from "@/lib/errors";
import { getExamState } from "@/lib/exam/engine";

export const dynamic = "force-dynamic";
export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const state = await getExamState(id).catch((e) => { if (e instanceof AppError && e.status === 404) return null; throw e; });
  if (!state) notFound();
  if (state.attempt.status !== "IN_PROGRESS") redirect(`/results/${id}`);
  return <ExamClient initial={state} />;
}
