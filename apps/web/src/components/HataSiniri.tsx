import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface HataSiniriProps {
  children: ReactNode;
}

interface HataSiniriDurum {
  hataVar: boolean;
}

// Render sırasında beklenmeyen bir hata olursa tüm uygulama beyaz ekrana düşmesin diye
// kökte yakalarız. Hata sınırları yalnızca sınıf bileşenleriyle yazılabilir.
export class HataSiniri extends Component<HataSiniriProps, HataSiniriDurum> {
  override state: HataSiniriDurum = { hataVar: false };

  static getDerivedStateFromError(): HataSiniriDurum {
    return { hataVar: true };
  }

  override componentDidCatch(hata: Error, bilgi: ErrorInfo): void {
    console.error('Beklenmeyen arayüz hatası:', hata, bilgi.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.hataVar) {
      return this.props.children;
    }

    return (
      <div className="uyari-kutusu uyari-hata" role="alert">
        <strong>Beklenmeyen bir hata oluştu</strong>
        <p className="uyari-mesaj">
          Sayfa görüntülenirken bir sorun çıktı. Sayfayı yenileyerek tekrar deneyebilirsiniz.
        </p>
        <div className="uyari-alt">
          <button
            type="button"
            className="buton buton-ikincil buton-kucuk"
            onClick={() => {
              window.location.reload();
            }}
          >
            Sayfayı yenile
          </button>
        </div>
      </div>
    );
  }
}
