import { Front } from "@/components/Front";
import { Inside } from "@/components/Inside";
import { Numbers } from "@/components/Numbers";
import saved from "@/data/show.json";

/** One story: an agent's email, and the person who decides. Everything else is on /rehearse and /proof. */
export default function Home() {
  const { value, at } = saved['rate:{"from":"USD","to":"INR"}'] as { value: { rate: number }; at: string };
  return <Front known={{ rate: value.rate, at, live: false }}><Inside /><Numbers /></Front>;
}
