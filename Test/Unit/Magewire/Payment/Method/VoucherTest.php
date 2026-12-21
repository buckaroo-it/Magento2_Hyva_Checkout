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

namespace Buckaroo\HyvaCheckout\Test\Unit\Magewire\Payment\Method;

use Buckaroo\HyvaCheckout\Magewire\Payment\Method\Voucher;
use Buckaroo\Magento2\Helper\PaymentGroupTransaction;
use Magento\Checkout\Model\Session as SessionCheckout;
use Magento\Framework\DataObject;
use Magento\Framework\UrlInterface;
use Magento\Quote\Model\Quote;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

class VoucherTest extends TestCase
{
    /** @var Quote|MockObject */
    private $quote;

    /** @var PaymentGroupTransaction|MockObject */
    private $groupTransaction;

    protected function setUp(): void
    {
        $this->quote = $this->getMockBuilder(Quote::class)->disableOriginalConstructor()->onlyMethods([])->getMock();
        $this->quote->setReservedOrderId('000000042');
        $this->quote->setGrandTotal(34.0);
        $this->groupTransaction = $this->createMock(PaymentGroupTransaction::class);
        $this->groupTransaction->method('getGroupTransactionItems')
            ->willReturn([new DataObject(['servicecode' => 'buckaroovoucher'])]);
    }

    /**
     * Some payment methods cannot pay the remaining amount, so the payment method list is refreshed
     * together with the price summary
     */
    public function testAnAppliedVoucherRefreshesThePaymentMethodsAndThePriceSummary(): void
    {
        $this->groupTransaction->method('getAlreadyPaid')->willReturn(10.0);

        $component = $this->createComponent();
        $component->refreshTotals();

        $events = array_map(function ($event) {
            return $event->serialize();
        }, $component->getEventQueue());

        self::assertContains(
            ['event' => 'refresh', 'params' => [], 'to' => 'checkout.payment.methods'],
            $events
        );
        self::assertContains(
            ['event' => 'payment_method_selected', 'params' => [['method' => 'buckaroo_magento2_voucher']]],
            $events
        );
        self::assertFalse($component->canSubmit);
    }

    public function testAVoucherThatCoversTheOrderAllowsPlacingIt(): void
    {
        $this->groupTransaction->method('getAlreadyPaid')->willReturn(34.0);

        $component = $this->createComponent();
        $component->refreshTotals();

        self::assertTrue($component->canSubmit);
    }

    private function createComponent(): Voucher
    {
        $session = $this->createMock(SessionCheckout::class);
        $session->method('getQuote')->willReturn($this->quote);

        return new Voucher(
            $this->createMock(UrlInterface::class),
            $session,
            $this->groupTransaction
        );
    }
}
