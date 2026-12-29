import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DirectInboxService } from '../../core/services/direct-inbox.service';
import { formatBytes } from '../../shared/format.utils';
import type { DirectInboxItem } from '../../transfer-engine/direct-inbox-store';

@Component({
  selector: 'app-direct-inbox',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './direct-inbox.component.html',
})
export class DirectInboxComponent implements OnInit {
  protected readonly inbox = inject(DirectInboxService);

  ngOnInit(): void {
    void this.inbox.refresh();
  }

  protected formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  protected receivedLabel(timestamp: number): string {
    return new Date(timestamp).toLocaleString();
  }

  protected share(item: DirectInboxItem): void {
    void this.inbox.share(item);
  }

  protected save(item: DirectInboxItem): void {
    void this.inbox.saveToDevice(item);
  }

  protected remove(item: DirectInboxItem): void {
    void this.inbox.remove(item);
  }

  protected clearAll(): void {
    void this.inbox.clearAll();
  }
}
