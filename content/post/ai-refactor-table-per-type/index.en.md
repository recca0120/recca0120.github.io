---
title: 'AI Refactoring Copies the Bad Design Too: From One Table per Type to an N×M Test Matrix'
description: 'A legacy system has one identical table per channel. AI refactoring copies it, and tests become a channel × page matrix. The right data model, partitioning, summary tables, and a refactor order that changes the entry point before the tables.'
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

A legacy system due for refactoring has one orders table per sales channel. With 10 channels, that's 10 tables with exactly the same structure. Eight pages read from them.

Hand the refactor to AI and it follows the existing design: a new channel gets another copied table, tests write straight into table names, and every channel × page gets its own full-page snapshot test. You end up with 80 green tests.

Only when you try to fix the table design do you find that all 80 tests are tied to the old table names. Instead of clearing the way for the refactor, the tests stand in front of it.

The refactoring project I recently took over was written entirely by AI, and this situation comes up a lot. This post isn't about that project. It uses a generic example to explain two things: the root cause is the table design, and how to write tests when you can't replace the tables in one go.

## What the legacy system looks like

One orders table per channel. Columns and indexes are identical; only the table name changes:

```text
orders_channel_a
orders_channel_b
orders_channel_c
... (10 tables)
```

To read a channel's data, the code splices the channel code into the table name:

```php
$table = 'orders_'.$channel;
$rows = DB::table($table)->whereBetween('created_at', [$from, $to])->get();
```

## What AI does by default when refactoring

AI handles one task at a time. The safest way to finish "wire up channel D" is to copy an existing channel. So you get:

- **Another copied migration**, 50 lines, differing only in the table name.
- **Table-name splicing scattered everywhere**, each place written slightly differently.
- **Tests that hard-code table names**, one per channel per page:

```php
class OrderDetailPageForChannelBTest extends TestCase
{
    public function test_order_detail_page_shows_channel_b_orders(): void
    {
        // Write straight into the old table name
        DB::table('orders_channel_b')->insert([
            'serial' => 'B-001',
            'amount' => 100,
            'raw' => json_encode(['name' => 'Mug', 'size' => 'L']),
        ]);

        // Hit the whole page and compare the full HTML
        $html = $this->get('/orders/detail?channel=channel_b')->getContent();

        $this->assertMatchesHtmlSnapshot($html);
    }
}
```

This test on its own isn't wrong. The problem is that it was copied 10 × 8 = 80 times:

- Most tests check the same code. Query, pagination, permissions and layout are the same for every channel.
- The real differences get buried. A wrong format shows up as a snapshot diff hundreds of lines long.
- Changing a shared column means updating 80 snapshots.
- Every test hard-codes an old table name, so the old table design is effectively nailed into the tests.

## The root cause: table design

"One identically structured table per type" is a named anti-pattern. Bill Karwin calls it **Metadata Tribbles** in *SQL Antipatterns*: a data value (the channel) has been moved into the table name.

The consequences are familiar:

- The table name becomes data that has to be assembled and validated everywhere.
- Adding a channel means changing the schema.
- Cross-channel queries have to run table by table, or as a long chain of `UNION`s.

The right model is **one table with a channel column**:

```sql
CREATE TABLE orders (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    channel    VARCHAR(32)     NOT NULL,
    serial     VARCHAR(64)     NOT NULL,
    amount     DECIMAL(15, 4)  NOT NULL,
    raw        JSON            NOT NULL,
    created_at DATETIME        NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_channel_serial (channel, serial),    -- serials can't repeat within a channel
    KEY idx_channel_created (channel, created_at)      -- query a channel over a time range
);
```

The usual reason for splitting into many tables is "a single table would get too big". That's a job for the database's own mechanisms, not for table names.

### Large data: use partitioning, and pick the right key

MySQL partitioning splits one logical table into several physical chunks underneath. The key you choose decides how much it helps:

- **Partition by channel (LIST)**: this just moves the 10 tables into one. Reports usually query across channels over a time range, so they still scan every partition. Limited benefit.
- **Partition by time (RANGE)**: most queries carry a date range, so only the relevant partitions are scanned. Archiving old data is a `DROP PARTITION` instead of a slow `DELETE`.

```sql
CREATE TABLE orders (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    channel    VARCHAR(32)     NOT NULL,
    serial     VARCHAR(64)     NOT NULL,
    amount     DECIMAL(15, 4)  NOT NULL,
    raw        JSON            NOT NULL,
    created_at DATETIME        NOT NULL,
    PRIMARY KEY (id, created_at),                      -- the partition key must be in every unique key
    KEY idx_channel_created (channel, created_at)
)
PARTITION BY RANGE COLUMNS (created_at) (
    PARTITION p2026_11 VALUES LESS THAN ('2026-12-01'),
    PARTITION p2026_12 VALUES LESS THAN ('2027-01-01'),
    PARTITION pmax     VALUES LESS THAN (MAXVALUE)
);
```

> Think through two limits before partitioning. First, the partition key must be part of every unique key, so once you partition by time you can no longer rely on `UNIQUE(channel, serial)` alone to reject duplicate serials; you need a small separate table of received serials, or a check before writing. Second, partitioned tables don't support foreign keys. Until the data is big enough to need partitioning, a single table with the right indexes is usually enough.

### Reports: read a summary table, not the raw rows

Reports want aggregates, such as order counts and amounts per day, per channel, per member. Those queries should read a precomputed summary table:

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

A scheduled job or an event updates the summary after orders are written. The report page goes from scanning tens of millions of rows to reading a few thousand daily aggregates.

## A refactor can't do it in one step

The theory is clear, but when refactoring a legacy system, production already has 10 tables full of data. You can't switch to a single table in one go. The order should be:

1. **Consolidate the entry point first**: every read and write goes through one repository, and the table name is decided in exactly one place.
2. **Write tests against the entry point**: arrange and assert through it, and test the differences, not the duplicates.
3. **Then change the table design**: swap "one table per channel" for a single table underneath the entry point. The tests barely change.

### Step 1: consolidate the entry point

Start with an interface that knows nothing about table names:

```php
interface OrderRepository
{
    public function save(Order $order): void;

    /** @return list<Order> */
    public function forChannel(string $channel, DateTimeInterface $from, DateTimeInterface $to): array;
}
```

Wrap the old "one table per channel" design in one implementation, and keep the table-name splicing only here:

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

Then replace each place that splices table names with a call to `OrderRepository`, one by one.

#### Transition period: define the table structure once

Until you switch to a single table, new channels still need tables. At the very least, stop copying migrations and define the structure once:

```php
final class OrderTable
{
    public static function name(string $channel): string
    {
        return 'orders_'.$channel;
    }

    // Transition period: each channel's table structure is defined here and only here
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

The migration for a new channel is down to one line:

```php
return new class extends Migration
{
    public function up(): void
    {
        OrderTable::create('channel_d');
    }
};
```

> Hard-code the channel inside the migration instead of reading config. A migration runs only once: after production has run it, adding a channel to config won't create the new table there, while a fresh environment running from scratch will build tables from the new config, so the two drift apart.

If you want the channel list maintained only in config, don't create tables in a migration. Use an idempotent sync command that runs on every deploy instead:

```php
// php artisan channels:sync: create tables that are in config but missing from the database; skip existing ones
foreach (config('channels') as $channel) {
    if (! Schema::hasTable(OrderTable::name($channel))) {
        OrderTable::create($channel);
    }
}
```

Now adding a channel only means editing config, and every environment converges to the same state after a deploy. The trade-off is one more deploy step, and table creation is no longer recorded in migrations. Either way, this is a transition-period measure that the single table will eventually replace.

### Step 2: tests on the entry point, covering differences, not duplicates

With the entry point consolidated, tests don't need to know table names, and they don't need to repeat themselves per channel.

**Test the shared flow once.** The page behaves the same for every channel, so keep one full-page test. Write data through the entry point and use a fake formatter:

```php
class OrderDetailPageTest extends TestCase
{
    public function test_order_detail_page_lists_orders_with_formatted_detail(): void
    {
        // Write through the entry point: the test doesn't know how many tables are underneath
        $this->app->make(OrderRepository::class)->save(
            new Order('channel_test', 'T-001', '100', ['detail' => 'anything'], now())
        );

        // A fake formatter: this test checks the page flow, not any channel's format
        $this->app->instance(FormatterRegistry::class, new FormatterRegistry([
            'channel_test' => new FixedFormatter('formatted detail'),
        ]));

        $this->get('/orders/detail?channel=channel_test')
            ->assertOk()
            ->assertSee('T-001')
            ->assertSee('formatted detail');
    }
}
```

The assertions only check what this test cares about instead of the full-page snapshot, so a layout change won't break it.

**Cover differences with unit tests.** What really differs between channels is how raw data becomes one column on the page: the formatter. Each channel gets a few data sets in a data provider:

```php
class OrderFormatterTest extends TestCase
{
    public static function orders(): iterable
    {
        yield 'channel_a multiple items' => ['channel_a', ['item' => 'T-shirt', 'qty' => 2], 'T-shirt × 2'];
        yield 'channel_b with size' => ['channel_b', ['name' => 'Mug', 'size' => 'L'], 'Mug (L)'];
        yield 'channel_b without size' => ['channel_b', ['name' => 'Mug'], 'Mug'];
        yield 'channel_c missing field' => ['channel_c', ['qty' => 1], '(detail missing)'];
    }

    #[DataProvider('orders')]
    public function test_formats_raw_order_into_detail(string $channel, array $raw, string $expected): void
    {
        $formatter = (new FormatterRegistry())->for($channel);

        $this->assertSame($expected, $formatter->format($raw));
    }
}
```

This layer touches neither the database nor HTTP, so each data set takes a few milliseconds. When channel B's format is wrong, the failure says "expected 'Mug (L)', got 'Mug / L'".

**One guard test to make sure every channel is wired up.** If you worry that the single page test lets a new channel slip through, one very cheap test covers it:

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
                "{$channel} has no formatter"
            );
        }
    }
}
```

### Step 3: change the table design; the tests barely change

The new single-table implementation has the same interface:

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

To make sure the old and new implementations behave the same, write one set of contract tests and run it against both:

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

Once the contract tests pass for both, switch the `OrderRepository` binding in the container to the new implementation. Then migrate the old tables' data into the new table, dual-write for a while if needed, and drop the old tables once everything checks out.

Throughout all this, the page test, formatter tests and guard test don't change at all, because they only ever knew `OrderRepository`.

## What each testing approach costs

Run the numbers for the opening scenario, 10 channels and 8 pages:

| Approach | Full-page tests | Cost of one more channel | Tests to change when the table design changes |
|---|---|---|---|
| Hard-coded table names, channel × page | 80 | 8 full-page tests | All 80 |
| Tests on the entry point, covering differences | 8 | A few data provider lines | Only the entry point's implementation tests |

No behavior goes untested: the page flow is tested, every channel's format is tested, and every channel being wired up is tested. The only things removed are the repetition and the dependency on old table names.

## Questions I ask when reviewing an AI refactor

AI is good at finishing a task the way things already are, but it won't question the existing design on its own. When I review AI refactors and tests, I start with:

- Does a new type mean another table and another migration? If so, the data model may be wrong.
- Do the tests hard-code table names? If so, every one of them has to be rewritten when the table design changes.
- Apart from names and data, are these tests identical? If so, they're duplicates and should become a data provider or move down a layer.
- When a test fails, can I tell directly which behavior broke? If all I get is a large snapshot diff, the assertion is too coarse.
- Is there a commit that deletes unit tests and replaces them with full-page assertions? That's moving in the wrong direction.

My previous post, [AI-Written Tests Took CI from 9 Minutes to Never Finishing]({{< ref "/post/ai-written-tests-ci-cost" >}}), covered the cost of putting tests at the wrong layer. This is the other side: when the data model is wrong, AI copies it, the tests copy it too, and together they lock the wrong design in place. To keep every layer of tests cheap, pair this with [DI + Fake + in-memory]({{< ref "/post/di-fake-in-memory-testing" >}}) to swap out external dependencies.

## References

- [Bill Karwin: SQL Antipatterns (Pragmatic Bookshelf)](https://pragprog.com/titles/bksap1/sql-antipatterns-volume-1/)
- [MySQL 8.4 Reference Manual: Partitioning](https://dev.mysql.com/doc/refman/8.4/en/partitioning.html)
- [MySQL 8.4: Partitioning Keys, Primary Keys, and Unique Keys](https://dev.mysql.com/doc/refman/8.4/en/partitioning-limitations-partitioning-keys-unique-keys.html)
- [Martin Fowler: Strangler Fig Application](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [PHPUnit: Data Providers](https://docs.phpunit.de/en/11.5/writing-tests-for-phpunit.html#data-providers)
- [Laravel: Database Migrations](https://laravel.com/docs/migrations)
- [Martin Fowler: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [Kent C. Dodds: Effective Snapshot Testing](https://kentcdodds.com/blog/effective-snapshot-testing)
