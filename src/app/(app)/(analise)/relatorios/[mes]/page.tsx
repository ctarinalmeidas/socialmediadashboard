"use client";
import { notFound, useParams } from "next/navigation";
import { ReportView } from "@/components/monthly-report";
import { isMonth } from "@/lib/monthly-report";
import { useStore } from "@/lib/store";

export default function MonthPage() {
  const { mes } = useParams<{ mes: string }>();
  const { brand } = useStore();
  if (!isMonth(mes)) notFound();
  return brand ? <ReportView key={brand.id} brand={brand} month={mes} /> : null;
}
