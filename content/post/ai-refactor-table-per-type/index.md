---
title: 'AI 重構舊系統會連壞設計一起複製：從一個類型一張表到 N×M 的測試矩陣'
description: '舊系統每個通路一張同結構的表，AI 重構時會照抄，測試也跟著寫成通路 × 頁面的矩陣。整理正確的資料模型、partition 與統計表，以及先收斂入口再換表的重構順序。'
slug: ai-refactor-table-per-type
date: '2026-12-16T14:15:00+08:00'
image: featured.jpg
categories:
- Testing
- Database
tags:
- Testing
- PHPUnit
- MySQL
- AI
- Claude Code
draft: false
---

一個要重構的舊系統，每個銷售通路一張訂單表，10 個通路就有 10 張結構完全相同的表。有 8 個頁面會讀這些表。

把重構交給 AI，它會照著舊設計做：新通路就再複製一張表，測試直接對表名寫資料，每個通路、每個頁面各寫一支整頁快照測試，最後是 80 支綠燈。

等你想修正資料表設計時才會發現，這 80 支測試全部綁在舊的表名上。測試沒有幫重構開路，反而擋在前面。

我最近接手的重構專案程式全部是 AI 寫的，這種情況很常見。這篇不談專案本身，用一個通用的例子說明兩件事：問題的根源在資料表設計，以及在不能一次改掉資料表的情況下，測試要怎麼寫。

## 舊系統的樣子

每個通路一張訂單表，欄位、索引完全一樣，只有表名不同：

```text
orders_channel_a
orders_channel_b
orders_channel_c
...（10 張）
```

程式要讀哪張表，就把通路代碼拼進表名：

```php
$table = 'orders_'.$channel;
$rows = DB::table($table)->whereBetween('created_at', [$from, $to])->get();
```

## AI 重構時的預設做法

AI 每次只處理眼前的任務。「接上新通路 D」最安全的完成方式，就是照著既有的通路複製一份。所以會出現這些結果：

- **migration 再複製一支**，50 行，只有表名不同。
- **拼表名的程式散落各處**，每個地方的寫法還不太一樣。
- **測試直接寫表名**，而且每個通路、每個頁面各一支：

```php
class OrderDetailPageForChannelBTest extends TestCase
{
    public function test_order_detail_page_shows_channel_b_orders(): void
    {
        // 直接對舊表名寫資料
        DB::table('orders_channel_b')->insert([
            'serial' => 'B-001',
            'amount' => 100,
            'raw' => json_encode(['name' => 'Mug', 'size' => 'L']),
        ]);

        // 打整個頁面，比對整頁 HTML
        $html = $this->get('/orders/detail?channel=channel_b')->getContent();

        $this->assertMatchesHtmlSnapshot($html);
    }
}
```

單看這一支沒有錯。問題是它被複製了 10 × 8 = 80 次：

- 大部分測試在驗同一段程式，頁面的查詢、分頁、權限、版面，每個通路走的都是同一套。
- 真正的差異被淹沒，格式錯了只看到一份幾百行的快照 diff。
- 改共用的欄位，80 份快照都要更新。
- 每支測試都寫死舊表名，舊的資料表設計等於被釘在測試裡。

## 根本問題：資料表設計

「每個類型一張結構相同的表」是一個有名字的反模式。Bill Karwin 在《SQL Antipatterns》裡叫它 **Metadata Tribbles**：把資料值（通路）放進了表名。

後果都很眼熟：

- 表名變成要到處組合、到處驗證的資料。
- 加一個通路要改 schema。
- 跨通路的查詢只能一張一張表跑，或是寫一長串 `UNION`。

正確的模型是**一張表，加一個通路欄位**：

```sql
CREATE TABLE orders (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    channel    VARCHAR(32)     NOT NULL,
    serial     VARCHAR(64)     NOT NULL,
    amount     DECIMAL(15, 4)  NOT NULL,
    raw        JSON            NOT NULL,
    created_at DATETIME        NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_serial (channel, serial),    -- 同一個通路的單號不能重複
    KEY idx_channel_created (channel, created_at)      -- 依通路查一段時間
);
```

拆成多張表，最常見的理由是「單一張表會太大」。這要用資料庫本身的機制處理，不該靠表名。

### 資料量大：用 partition，key 要選對

MySQL 的 partition 讓一張邏輯上的表，在底層拆成多個實體區塊。key 的選擇決定了效果：

- **用通路做 partition（LIST）**：等於把原本的 10 張表搬進一張表。報表通常是跨通路查一段時間，還是要掃全部 partition，幫助有限。
- **用時間做 partition（RANGE）**：查詢大多帶日期範圍，只會掃到需要的 partition。歸檔舊資料直接 `DROP PARTITION`，不必慢慢 `DELETE`。

```sql
CREATE TABLE orders (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    channel    VARCHAR(32)     NOT NULL,
    serial     VARCHAR(64)     NOT NULL,
    amount     DECIMAL(15, 4)  NOT NULL,
    raw        JSON            NOT NULL,
    created_at DATETIME        NOT NULL,
    PRIMARY KEY (id, created_at),                      -- partition key 必須在每個 unique key 裡
    KEY idx_channel_created (channel, created_at)
)
PARTITION BY RANGE COLUMNS (created_at) (
    PARTITION p2026_11 VALUES LESS THAN ('2026-12-01'),
    PARTITION p2026_12 VALUES LESS THAN ('2027-01-01'),
    PARTITION pmax     VALUES LESS THAN (MAXVALUE)
);
```

> partition 有兩個限制要先想清楚。第一，partition key 必須包含在每一個 unique key 裡，所以用時間做 partition 之後，沒辦法再只靠 `UNIQUE(channel, serial)` 擋掉重複的單號，得另外用一張小表記錄已收過的單號，或是在寫入前檢查。第二，partition 表不支援 foreign key。資料量還沒大到需要 partition 時，單表加上正確的索引通常就夠了。

### 報表：讀統計表，不要每次掃明細

報表要的是彙總數字，例如每天、每個通路、每個會員的訂單數和金額。這種查詢應該讀預先算好的統計表：

```sql
CREATE TABLE order_daily_stats (
    stat_date   DATE            NOT NULL,
    channel     VARCHAR(32)     NOT NULL,
    member_id   BIGINT UNSIGNED NOT NULL,
    order_count INT UNSIGNED    NOT NULL,
    amount      DECIMAL(18, 4)  NOT NULL,
    PRIMARY KEY (stat_date, channel, member_id)
);
```

明細寫入後，由排程或事件更新統計表。報表頁讀的資料量從幾千萬筆明細，降到每天幾千筆彙總。

## 重構不能一步到位

道理很清楚，但重構舊系統時，正式環境已經有 10 張表和大量資料，不可能一次換成單表。順序應該是：

1. **先收斂入口**：所有讀寫都經過同一個 repository，表名只在一個地方決定。
2. **測試寫在入口上**：準備資料、驗證結果都透過入口，測差異，不測重複。
3. **再換資料表設計**：入口底下從「每個通路一張表」換成單表，測試幾乎不用改。

### 第一步：收斂入口

先定義一個不認識表名的介面：

```php
interface OrderRepository
{
    public function save(Order $order): void;

    /** @return list<Order> */
    public function forChannel(string $channel, DateTimeInterface $from, DateTimeInterface $to): array;
}
```

舊的「每個通路一張表」包在一個實作裡，拼表名的邏輯只留在這裡：

```php
final class PerChannelTableOrderRepository implements OrderRepository
{
    public function save(Order $order): void
    {
        DB::table(OrderTable::name($order->channel))->insert($order->toRow());
    }

    public function forChannel(string $channel, DateTimeInterface $from, DateTimeInterface $to): array
    {
        return DB::table(OrderTable::name($channel))
            ->whereBetween('created_at', [$from, $to])
            ->get()
            ->map(fn (object $row): Order => Order::fromRow($channel, $row))
            ->all();
    }
}
```

然後把各處拼表名的程式，逐一改成呼叫 `OrderRepository`。

#### 過渡期：表結構只定義一次

換成單表之前，新通路還是得建表。至少不要再複製 migration，表結構只定義一次：

```php
final class OrderTable
{
    public static function name(string $channel): string
    {
        return 'orders_'.$channel;
    }

    // 過渡期：每個通路的表結構只在這裡定義一次
    public static function define(Blueprint $table): void
    {
        $table->id();
        $table->string('serial')->unique();
        $table->decimal('amount', 15, 4);
        $table->json('raw');
        $table->timestamps();
    }

    public static function create(string $channel): void
    {
        Schema::create(self::name($channel), fn (Blueprint $t) => self::define($t));
    }
}
```

加新通路的 migration 只剩一行：

```php
return new class extends Migration
{
    public function up(): void
    {
        OrderTable::create('channel_d');
    }
};
```

> migration 裡的通路要寫死，不要去讀 config。migration 只會執行一次：正式環境跑過之後，config 再加通路也不會補建表；新環境從頭跑時卻會照新的 config 建表，兩邊就不一致了。

如果希望通路清單只在 config 維護一份，建表就不要放在 migration，改成一支可以重複執行的同步指令，每次部署都跑：

```php
// php artisan channels:sync：config 裡有、資料庫還沒有的表就補建，已經存在的略過
foreach (config('channels') as $channel) {
    if (! Schema::hasTable(OrderTable::name($channel))) {
        OrderTable::create($channel);
    }
}
```

這樣加通路只要改 config，部署後每個環境都會收斂到同一個狀態。代價是部署流程要多一步，建表也不再記錄在 migration 裡。不管用哪一種，這都只是過渡期的做法，最後會被單表取代。

### 第二步：測試寫在入口上，測差異不測重複

入口收斂之後，測試就不需要知道表名，也不需要每個通路各測一遍。

**共用流程只測一次。** 頁面行為對每個通路都一樣，整頁測試只留一支，資料透過入口寫入，formatter 用假的：

```php
class OrderDetailPageTest extends TestCase
{
    public function test_order_detail_page_lists_orders_with_formatted_detail(): void
    {
        // 透過入口寫資料：測試不知道底下是幾張表
        $this->app->make(OrderRepository::class)->save(
            new Order('channel_test', 'T-001', '100', ['detail' => 'anything'], now())
        );

        // 假的 formatter：這支測試驗的是頁面流程，不是任何一個通路的格式
        $this->app->instance(FormatterRegistry::class, new FormatterRegistry([
            'channel_test' => new FixedFormatter('格式化後的明細'),
        ]));

        $this->get('/orders/detail?channel=channel_test')
            ->assertOk()
            ->assertSee('T-001')
            ->assertSee('格式化後的明細');
    }
}
```

斷言只檢查這支測試在乎的東西，不再比對整頁快照，版面改了也不會跟著壞。

**差異用單元測試。** 通路之間真正不同的是「原始資料怎麼轉成畫面上那一欄」，也就是 formatter。每個通路寫成 data provider 裡的幾組資料：

```php
class OrderFormatterTest extends TestCase
{
    public static function orders(): iterable
    {
        yield 'channel_a 多件' => ['channel_a', ['item' => 'T-shirt', 'qty' => 2], 'T-shirt × 2'];
        yield 'channel_b 有尺寸' => ['channel_b', ['name' => 'Mug', 'size' => 'L'], 'Mug（L）'];
        yield 'channel_b 沒有尺寸' => ['channel_b', ['name' => 'Mug'], 'Mug'];
        yield 'channel_c 缺欄位' => ['channel_c', ['qty' => 1], '（明細缺漏）'];
    }

    #[DataProvider('orders')]
    public function test_formats_raw_order_into_detail(string $channel, array $raw, string $expected): void
    {
        $formatter = (new FormatterRegistry())->for($channel);

        $this->assertSame($expected, $formatter->format($raw));
    }
}
```

這一層不碰資料庫，也不發 HTTP，一組資料只要幾毫秒。通路 B 格式錯了，失敗訊息會直接寫「預期『Mug（L）』，實際『Mug / L』」。

**一支守門測試，確保每個通路都接上。** 整頁只測一個通路，擔心新通路漏接的話，用一支很便宜的測試擋住：

```php
class ChannelRegistrationTest extends TestCase
{
    public function test_every_channel_has_a_formatter(): void
    {
        $registry = new FormatterRegistry();

        foreach (config('channels') as $channel) {
            $this->assertInstanceOf(
                OrderFormatter::class,
                $registry->for($channel),
                "{$channel} 沒有對應的 formatter"
            );
        }
    }
}
```

### 第三步：換資料表設計，測試幾乎不用改

新的單表實作，介面和舊的一樣：

```php
final class SingleTableOrderRepository implements OrderRepository
{
    public function save(Order $order): void
    {
        DB::table('orders')->insert(['channel' => $order->channel] + $order->toRow());
    }

    public function forChannel(string $channel, DateTimeInterface $from, DateTimeInterface $to): array
    {
        return DB::table('orders')
            ->where('channel', $channel)
            ->whereBetween('created_at', [$from, $to])
            ->get()
            ->map(fn (object $row): Order => Order::fromRow($channel, $row))
            ->all();
    }
}
```

要確定新舊兩個實作行為一致，寫一組契約測試，兩個實作各跑一次：

```php
abstract class OrderRepositoryContractTest extends TestCase
{
    abstract protected function repository(): OrderRepository;

    public function test_saved_order_can_be_read_back_by_channel(): void
    {
        $repo = $this->repository();
        $repo->save(new Order('channel_a', 'A-001', '100', [], new DateTimeImmutable('2026-12-01 10:00')));

        $orders = $repo->forChannel('channel_a', new DateTimeImmutable('2026-12-01'), new DateTimeImmutable('2026-12-02'));

        $this->assertSame(['A-001'], array_map(fn (Order $o) => $o->serial, $orders));
    }

    public function test_orders_of_other_channels_are_not_returned(): void
    {
        $repo = $this->repository();
        $repo->save(new Order('channel_b', 'B-001', '100', [], new DateTimeImmutable('2026-12-01 10:00')));

        $this->assertSame([], $repo->forChannel('channel_a', new DateTimeImmutable('2026-12-01'), new DateTimeImmutable('2026-12-02')));
    }
}

final class PerChannelTableOrderRepositoryTest extends OrderRepositoryContractTest
{
    protected function repository(): OrderRepository
    {
        OrderTable::create('channel_a');
        OrderTable::create('channel_b');

        return new PerChannelTableOrderRepository();
    }
}

final class SingleTableOrderRepositoryTest extends OrderRepositoryContractTest
{
    protected function repository(): OrderRepository
    {
        return new SingleTableOrderRepository();
    }
}
```

契約測試兩邊都過了，就把 container 裡的 `OrderRepository` 換成新的實作。接著把舊表的資料搬進新表，必要時先雙寫一段時間，確認無誤再移除舊表。

這段期間，頁面測試、formatter 測試、守門測試一支都不用改，因為它們從頭到尾只認 `OrderRepository`。

## 兩種測試寫法的成本

拿開頭的情境算一次，10 個通路、8 個頁面：

| 寫法 | 整頁測試 | 加一個通路要多寫 | 換資料表設計時要改的測試 |
|---|---|---|---|
| 直接寫表名，通路 × 頁面 | 80 支 | 8 支整頁測試 | 全部 80 支 |
| 測試寫在入口上，測差異 | 8 支 | data provider 幾行 | 只有入口的實作測試 |

驗到的行為沒有變少：頁面流程有測，每個通路的格式有測，每個通路都有接上也有測。少掉的只是重複，以及對舊表名的依賴。

## 檢查 AI 重構時，我會問的問題

AI 很會照著現有的樣子把任務做完，但不會主動質疑現有的設計。review AI 的重構和測試時，我會先問：

- 加一個新類型，是不是又多了一張表、一支 migration？是的話，資料模型可能有問題。
- 測試有沒有直接寫表名？有的話，之後改資料表設計時，這些測試都要重寫。
- 這幾支測試除了名稱和資料，是不是都一樣？一樣就是重複，該合併成 data provider，或往下移一層。
- 測試失敗時，能不能直接看出是哪個行為錯了？只能看到一大份快照的 diff，就代表斷言太粗。
- 有沒有「刪掉單元測試，改成整頁斷言」的 commit？這是往錯的方向走。

上一篇 [AI 寫的測試讓 CI 從 9 分鐘變成跑不完]({{< ref "/post/ai-written-tests-ci-cost" >}}) 講的是測試放錯層造成的成本。這篇是另一面：資料模型錯了，AI 會照著複製，測試也會跟著複製，最後把錯的設計釘死。要讓每一層測試都便宜，可以搭配 [DI + Fake + in-memory]({{< ref "/post/di-fake-in-memory-testing" >}}) 把外部依賴換掉。

## 參考資源

- [Bill Karwin：SQL Antipatterns（Pragmatic Bookshelf）](https://pragprog.com/titles/bksap1/sql-antipatterns-volume-1/)
- [MySQL 8.4 Reference Manual：Partitioning](https://dev.mysql.com/doc/refman/8.4/en/partitioning.html)
- [MySQL 8.4：Partitioning Keys, Primary Keys, and Unique Keys](https://dev.mysql.com/doc/refman/8.4/en/partitioning-limitations-partitioning-keys-unique-keys.html)
- [Martin Fowler：Strangler Fig Application](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [PHPUnit：Data Providers](https://docs.phpunit.de/en/11.5/writing-tests-for-phpunit.html#data-providers)
- [Laravel：Database Migrations](https://laravel.com/docs/migrations)
- [Martin Fowler：The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [Kent C. Dodds：Effective Snapshot Testing](https://kentcdodds.com/blog/effective-snapshot-testing)
