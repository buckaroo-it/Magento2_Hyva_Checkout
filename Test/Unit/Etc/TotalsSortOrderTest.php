<?php
/**
 * Buckaroo Magento 2 payment module (https://www.buckaroo.eu/)
 *
 * Copyright (c) Buckaroo B.V.
 * See LICENSE for license details.
 *
 * Support: support@buckaroo.nl
 *
 * @copyright Copyright (c) Buckaroo B.V.
 * @license   MIT
 */

declare(strict_types=1);

namespace Buckaroo\HyvaCheckout\Test\Unit\Etc;

use PHPUnit\Framework\TestCase;

/**
 * Hyvä Checkout orders the price summary rows by sales/totals_sort, and a segment without an
 * entry there sorts as 0, above the subtotal. The payment fee must sit right below the subtotal,
 * as it does on Luma.
 */
class TotalsSortOrderTest extends TestCase
{
    /**
     * Magento_Sales defaults for sales/totals_sort.
     */
    private const CORE_SORT_ORDER = [
        'subtotal'    => 10,
        'discount'    => 20,
        'shipping'    => 30,
        'tax'         => 40,
        'grand_total' => 100,
    ];

    public function testPaymentFeeHasASortOrder(): void
    {
        self::assertArrayHasKey('buckaroo_fee', self::moduleSortOrder());
    }

    public function testPaymentFeeIsShownDirectlyBelowTheSubtotal(): void
    {
        $sortOrder = array_merge(self::CORE_SORT_ORDER, self::moduleSortOrder());

        $segments = ['grand_total', 'tax', 'shipping', 'buckaroo_fee', 'subtotal'];
        // Same comparison as Hyva\Checkout\ViewModel\Checkout\PriceSummary\TotalSegments::getTotals().
        usort($segments, static function (string $a, string $b) use ($sortOrder): int {
            return ($sortOrder[$a] ?? 0) - ($sortOrder[$b] ?? 0);
        });

        self::assertSame(['subtotal', 'buckaroo_fee', 'shipping', 'tax', 'grand_total'], $segments);
    }

    public function testPaymentFeeIsShownAboveTheDiscount(): void
    {
        $fee = self::moduleSortOrder()['buckaroo_fee'] ?? 0;

        self::assertGreaterThan(self::CORE_SORT_ORDER['subtotal'], $fee);
        self::assertLessThan(self::CORE_SORT_ORDER['discount'], $fee);
    }

    /**
     * @return array<string, int>
     */
    private static function moduleSortOrder(): array
    {
        $xml = simplexml_load_file(dirname(__DIR__, 3) . '/etc/config.xml');
        self::assertNotFalse($xml, 'etc/config.xml is not valid XML.');

        $sortOrder = [];
        foreach ($xml->xpath('/config/default/sales/totals_sort/*') ?: [] as $node) {
            $sortOrder[$node->getName()] = (int)(string)$node;
        }

        return $sortOrder;
    }
}
