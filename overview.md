Problem:
Tokenized stocks như Apple, Nvidia, Microsoft giúp nhà đầu tư dễ dàng tiếp cận từng tài sản onchain. Nhưng một người có $10,000 vẫn phải tự quyết định nên mua gì, phân bổ bao nhiêu và khi nào cần rebalance.

UniR:
UniR lấy một phương pháp đầu tư đã tồn tại và biến nó thành một portfolio có thể thực thi onchain.

Ví dụ, S&P 500 Equal Weight là một methodology trong đó các cổ phiếu trong S&P 500 được phân bổ tỷ trọng bằng nhau và rebalance định kỳ.

UniR có thể áp dụng methodology này lên các tokenized stocks:

Investment methodology → chọn các tài sản phù hợp → phân bổ theo rules → rebalance → 1 portfolio token.

Như vậy, thay vì nhà đầu tư phải tự quản lý hàng trăm tokenized stocks, họ chỉ cần mua một UniR portfolio token đại diện cho cả chiến lược.

Nói đơn giản:

> Tokenization giúp từng tài sản có thể đầu tư onchain. UniR biến các tài sản đó thành một chiến lược đầu tư có thể mua được.

Các requirement phải giải quyết trong week 1-2:

Hiểu đơn giản nó là 1 cái tokenized index fund

idea thì anh muốn nó sẽ lấy usdc ở stellar đi mua token stock ở các chain khác, đồng thời issue một cái token index trên stellar

1shares = giá chia total shares

chain khác thì sẽ gồm Solana + Robinhood

flow

issue index token trên Stellar, định giá 1U thời điểm ban đầu, mình có thể bootstrap 100-200 U để mua một rỏ stock token trên SOL hoặc Robinhood

Sau đó oracle giá của index dựa trên tổng giá trị của pool/shares là ra giá
