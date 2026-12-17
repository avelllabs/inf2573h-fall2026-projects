import { redirect } from "next/navigation";

// Sign-in now lives on the entry page (/). Old links to /login still work.
export default function LoginPage() {
  redirect("/");
}
