import Image from "next/image";
import Link from "next/link";

export default function CheckHeader() {
  return (
    <header className="check-header">
      <Link className="check-brand" href="/" aria-label="وسيط شوب — الصفحة الرئيسية">
        <Image src="/logo.svg" alt="" width={44} height={44} priority />
        <span><strong>وسيط شوب</strong><small translate="no">WASEET CHECK</small></span>
      </Link>
      <nav aria-label="روابط Waseet Check">
        <Link href="/">العودة إلى وسيط شوب</Link>
        <Link className="check-header-cta" href="/#contact">اطلب تطوير موقعك</Link>
      </nav>
    </header>
  );
}
