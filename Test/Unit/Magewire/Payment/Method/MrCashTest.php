<?php

declare(strict_types=1);

namespace Buckaroo\HyvaCheckout\Test\Unit\Magewire\Payment\Method;

use Buckaroo\HyvaCheckout\Magewire\Payment\Method\MrCash;
use Buckaroo\Magento2\Model\ConfigProvider\Method\Mrcash as MethodConfigProvider;
use Hyva\Checkout\Model\Magewire\Component\Evaluation\ErrorEventMessage;
use Hyva\Checkout\Model\Magewire\Component\Evaluation\Success;
use Hyva\Checkout\Model\Magewire\Component\EvaluationResultFactory;
use Magento\Checkout\Model\Session as SessionCheckout;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\Quote;
use Magento\Quote\Model\Quote\Payment;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;
use Rakit\Validation\Validator;

/**
 * Bancontact card details are entered in Buckaroo Hosted Fields when they are enabled for Bancontact,
 * and the order is then paid with the Hosted Fields session.
 */
class MrCashTest extends TestCase
{
    /** @var MethodConfigProvider|MockObject */
    private $config;

    /** @var CartRepositoryInterface|MockObject */
    private $quoteRepository;

    private array $paymentInfo = [];

    protected function setUp(): void
    {
        $this->config = $this->createMock(MethodConfigProvider::class);
        $this->quoteRepository = $this->createMock(CartRepositoryInterface::class);
    }

    public function testHostedFieldsFollowTheBancontactSetting(): void
    {
        $this->config->method('isHostedFieldsEnabled')->willReturnOnConsecutiveCalls(true, false);
        $component = $this->createComponent();

        self::assertTrue($component->showHostedFields());
        self::assertFalse($component->showHostedFields());
    }

    public function testCompletionNeedsTheHostedFieldsSessionWhenHostedFieldsAreEnabled(): void
    {
        $this->config->method('isHostedFieldsEnabled')->willReturn(true);
        $component = $this->createComponent();

        self::assertInstanceOf(ErrorEventMessage::class, $component->evaluateCompletion($this->resultFactory()));

        $component->updatedEncryptedData('session-id');
        self::assertInstanceOf(Success::class, $component->evaluateCompletion($this->resultFactory()));
    }

    public function testRedirectNeedsNoCardDetails(): void
    {
        $this->config->method('isHostedFieldsEnabled')->willReturn(false);

        self::assertInstanceOf(
            Success::class,
            $this->createComponent()->evaluateCompletion($this->resultFactory())
        );
    }

    public function testSessionIsStoredWithTheModeThatPaysWithHostedFields(): void
    {
        $this->quoteRepository->expects(self::once())->method('save');

        $result = $this->createComponent()->updatedEncryptedData('session-id');

        self::assertSame('session-id', $result);
        self::assertSame('session-id', $this->paymentInfo['customer_encrypteddata']);
        self::assertSame('hosted_fields', $this->paymentInfo['client_side_mode']);
    }

    public function testEmptySessionIsNotStored(): void
    {
        $this->config->method('isHostedFieldsEnabled')->willReturn(true);
        $component = $this->createComponent();

        self::assertNull($component->updatedEncryptedData(''));
        self::assertNull($this->paymentInfo['customer_encrypteddata']);
        self::assertInstanceOf(ErrorEventMessage::class, $component->evaluateCompletion($this->resultFactory()));
    }

    public function testHostedFieldsSettingsComeFromTheBancontactConfiguration(): void
    {
        $placeholders = ['cardholderName' => 'Name on card', 'cardNumber' => '6703', 'expiryDate' => 'MM/YY'];
        $styling = [
            'textColor'        => '#111111',
            'backgroundColor'  => 'transparent',
            'borderColor'      => '',
            'placeholderColor' => '#999999',
            'fontSize'         => '16px',
            'fontFamily'       => 'Arial',
            'borderRadius'     => '4px',
        ];
        $this->config->method('getHostedFieldsPlaceholders')->willReturn($placeholders);
        $this->config->method('getHostedFieldsStyling')->willReturn($styling);

        self::assertSame(
            ['placeholders' => $placeholders, 'styling' => $styling],
            $this->createComponent()->getHostedFieldsSettings()
        );
    }

    public function testSettingsReadersCannotBeCalledFromTheBrowser(): void
    {
        $uncallables = (new \ReflectionProperty(MrCash::class, 'uncallables'))->getValue($this->createComponent());

        self::assertContains('getHostedFieldsSettings', $uncallables);
        self::assertContains('showHostedFields', $uncallables);
    }

    private function createComponent(): MrCash
    {
        $payment = $this->createMock(Payment::class);
        $payment->method('setAdditionalInformation')
            ->willReturnCallback(function ($key, $value) use ($payment) {
                $this->paymentInfo[$key] = $value;
                return $payment;
            });
        $quote = $this->createMock(Quote::class);
        $quote->method('getPayment')->willReturn($payment);
        $session = $this->createMock(SessionCheckout::class);
        $session->method('getQuote')->willReturn($quote);

        return new MrCash(new Validator(), $session, $this->quoteRepository, $this->config);
    }

    private function resultFactory(): EvaluationResultFactory
    {
        $error = $this->createMock(ErrorEventMessage::class);
        $error->method('withCustomEvent')->willReturnSelf();
        $error->method('withMessage')->willReturnSelf();
        $factory = $this->createMock(EvaluationResultFactory::class);
        $factory->method('createErrorMessageEvent')->willReturn($error);
        $factory->method('createSuccess')->willReturn($this->createMock(Success::class));

        return $factory;
    }
}
