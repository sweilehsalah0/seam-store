import { redirect } from "next/navigation";

// The customer storefront no longer hosts an administration interface.
// Send direct /admin visits to the dedicated administration website.
export default function LegacyAdminRoute() {
  redirect("https://seram-admin-boukesalah901-5394.vercel.app");
}
