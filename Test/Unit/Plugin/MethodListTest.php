<?php

declare(strict_types=1);

namespace Buckaroo\HyvaCheckout\Test\Unit\Plugin;

use Buckaroo\HyvaCheckout\Plugin\MethodList;
use Buckaroo\Magento2\Model\ConfigProvider\Method\AbstractConfigProvider;
use Buckaroo\Magento2\Model\ConfigProvider\Method\Factory;
use Hyva\Checkout\Model\MethodMetaDataFactory;
use Hyva\Checkout\Model\MethodMetaDataInterface;
use Hyva\Checkout\ViewModel\Checkout\Payment\MethodList as HyvaMethodList;
use Magento\Framework\View\Element\Template;
use Magento\Payment\Model\MethodInterface;
use PHPUnit\Framework\TestCase;

/**
 * Buckaroo payment methods get their Hyvä Checkout logo (inlined as SVG) from the Magento 2 plugin's images.
 */
class MethodListTest extends TestCase
{
    /**
     * @return array<string, mixed> the data the method metadata is created with
     */
    private function metaDataFor(string $methodCode): array
    {
        $config = $this->createMock(AbstractConfigProvider::class);
        $config->method('getSubtext')->willReturn('Pay with your bank');

        $configFactory = $this->createMock(Factory::class);
        $configFactory->method('get')->with($methodCode)->willReturn($config);

        $created = [];
        $metaDataFactory = $this->getMockBuilder(MethodMetaDataFactory::class)
            ->disableOriginalConstructor()
            ->onlyMethods(['create'])
            ->getMock();
        $metaDataFactory->method('create')->willReturnCallback(
            function (array $arguments) use (&$created) {
                $created = $arguments['data'];
                return $this->createMock(MethodMetaDataInterface::class);
            }
        );

        $method = $this->createMock(MethodInterface::class);
        $method->method('getCode')->willReturn($methodCode);

        (new MethodList($configFactory, $metaDataFactory))->aroundGetMethodMetaData(
            $this->createMock(HyvaMethodList::class),
            function () {
                $this->fail('Buckaroo methods must not fall back to the default Hyvä metadata.');
            },
            $this->createMock(Template::class),
            $method
        );

        return $created;
    }

    public function testPayByBankUsesTheSvgLogo(): void
    {
        $data = $this->metaDataFor('buckaroo_magento2_paybybank');

        $this->assertSame('Buckaroo_Magento2::images/svg/paybybank.svg', $data['icon']['svg']);
        $this->assertSame('Pay with your bank', $data['subtitle']);
    }

    /**
     * @dataProvider otherLogos
     */
    public function testOtherLogosAreUnchanged(string $methodCode, string $logo): void
    {
        $this->assertSame("Buckaroo_Magento2::images/$logo", $this->metaDataFor($methodCode)['icon']['svg']);
    }

    public static function otherLogos(): array
    {
        return [
            'mapped' => ['buckaroo_magento2_mrcash', 'svg/bancontact.svg'],
            'ideal' => ['buckaroo_magento2_ideal', 'svg/ideal-wero.svg'],
            'by method code' => ['buckaroo_magento2_eps', 'svg/eps.svg'],
        ];
    }
}
