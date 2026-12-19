import Image from "next/image";
import Link from "next/link";

type CheckHeaderProps = {
  onRescan?: () => void;
  rescanDisabled?: boolean;
  rescanPending?: boolean;
  rescanTitle?: string;
};

export default function CheckHeader({ onRescan, rescanDisabled = false, rescanPending = false, rescanTitle }: CheckHeaderProps) {
  const reportActions = Boolean(onRescan);

  return (
    <header className="check-header">
      <Link className="check-brand" href="/" aria-label="وسيط شوب — الصفحة الرئيسية">
        <Image src="/logo.svg" alt="" width={44} height={44} priority />
        <span><strong>وسيط شوب</strong><small translate="no">WASEET CHECK</small></span>
      </Link>
      <nav aria-label="روابط Waseet Check">
        {reportActions ? (
          <>
            <Link className="check-header-action" href="/check">فحص جديد</Link>
            <button className="check-header-action check-header-rescan" type="button" onClick={onRescan} disabled={rescanDisabled || rescanPending} title={rescanTitle}>
              {rescanPending ? "جارٍ الفحص…" : "إعادة الفحص"}
            </button>
          </>
        ) : (
          <>
            <Link href="/">العودة إلى وسيط شوب</Link>
            <Link className="check-header-cta" href="/#contact">اطلب تطوير موقعك</Link>
          </>
        )}
      </nav>
    </header>
  );
}
